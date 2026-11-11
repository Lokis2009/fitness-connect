import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { getEnvConfig } from '../config';
import { propsOf, type CfnProps } from '../testing/template';
import { ApiStack } from './api-stack';
import { BaseStack } from './base-stack';

const env = { account: '111111111111', region: 'eu-central-1' };

let template: Template;

beforeAll(() => {
  const app = new App();
  const config = getEnvConfig('dev');
  const base = new BaseStack(app, 'base', { env, config });
  const api = new ApiStack(app, 'api', {
    env,
    config,
    base,
    imageTag: 'abc1234',
  });
  template = Template.fromStack(api);
});

describe('ApiStack load balancer', () => {
  it('is internet facing', () => {
    template.hasResourceProperties(
      'AWS::ElasticLoadBalancingV2::LoadBalancer',
      {
        Scheme: 'internet-facing',
        Type: 'application',
      },
    );
  });

  it('forwards to the API on port 3000 and checks /v1/health', () => {
    template.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', {
      Port: 3000,
      Protocol: 'HTTP',
      TargetType: 'ip',
      HealthCheckPath: '/v1/health',
    });
    template.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', {
      Port: 80,
      Protocol: 'HTTP',
    });
  });
});

describe('ApiStack task definitions', () => {
  function containerOf(family: string) {
    const match = propsOf(template, 'AWS::ECS::TaskDefinition').find(
      (d) => d['Family'] === family,
    );
    expect(match).toBeDefined();
    return (match as CfnProps)['ContainerDefinitions'][0];
  }

  it('defines api, migrate and seed from the same image tag', () => {
    for (const family of ['fc-dev-api', 'fc-dev-migrate', 'fc-dev-seed']) {
      expect(JSON.stringify(containerOf(family).Image)).toContain(':abc1234');
    }
  });

  it('runs the API in development mode with database settings and secrets', () => {
    const container = containerOf('fc-dev-api');
    expect(container.Environment).toEqual(
      expect.arrayContaining([
        { Name: 'NODE_ENV', Value: 'development' },
        { Name: 'DB_NAME', Value: 'fitness_connect' },
        { Name: 'DB_HOST', Value: expect.anything() },
        { Name: 'DB_PORT', Value: expect.anything() },
        { Name: 'API_PORT', Value: '3000' },
      ]),
    );
    const secretNames = container.Secrets.map((s: { Name: string }) => s.Name);
    expect(secretNames).toEqual(
      expect.arrayContaining(['DB_USER', 'DB_PASSWORD', 'JWT_DEV_SECRET']),
    );
    expect(container.PortMappings).toEqual([
      expect.objectContaining({ ContainerPort: 3000 }),
    ]);
  });

  it('overrides the command for the one-off migrate and seed tasks', () => {
    expect(containerOf('fc-dev-migrate').Command).toEqual([
      'node',
      'migrate.js',
    ]);
    expect(containerOf('fc-dev-seed').Command).toEqual(['node', 'seed.js']);
  });

  it('ships container logs to the shared log group', () => {
    const logging = containerOf('fc-dev-api').LogConfiguration;
    expect(logging.LogDriver).toBe('awslogs');
  });
});

describe('ApiStack service', () => {
  it('runs one Fargate task in public subnets with a public address', () => {
    template.hasResourceProperties('AWS::ECS::Service', {
      LaunchType: 'FARGATE',
      DesiredCount: 1,
      NetworkConfiguration: {
        AwsvpcConfiguration: Match.objectLike({ AssignPublicIp: 'ENABLED' }),
      },
    });
  });

  it('lets AWS name the service, so a replacement does not clash with the old one', () => {
    const services = propsOf(template, 'AWS::ECS::Service');
    expect(services).toHaveLength(1);
    expect(services[0]?.['ServiceName']).toBeUndefined();
  });

  it('rolls back a deployment that fails its health check', () => {
    template.hasResourceProperties('AWS::ECS::Service', {
      DeploymentConfiguration: Match.objectLike({
        DeploymentCircuitBreaker: { Enable: true, Rollback: true },
      }),
    });
  });

  it('exports what the pipeline needs to run the one-off tasks', () => {
    for (const name of [
      'ClusterName',
      'ServiceName',
      'TaskSubnets',
      'TaskSecurityGroup',
      'LoadBalancerDnsName',
    ]) {
      template.hasOutput(name, {});
    }
  });
});
