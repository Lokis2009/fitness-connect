import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { getEnvConfig } from '../config';
import { propsOf } from '../testing/template';
import { BaseStack } from './base-stack';

const env = { account: '111111111111', region: 'eu-central-1' };

let template: Template;

beforeAll(() => {
  const stack = new BaseStack(new App(), 'base', {
    env,
    config: getEnvConfig('dev'),
  });
  template = Template.fromStack(stack);
});

describe('BaseStack network', () => {
  it('spans two availability zones without a NAT gateway', () => {
    template.resourceCountIs('AWS::EC2::NatGateway', 0);
    template.resourceCountIs('AWS::EC2::Subnet', 4);
  });

  it('puts the database in subnets without a route to the internet', () => {
    const subnetGroup = template.findResources('AWS::RDS::DBSubnetGroup');
    expect(Object.keys(subnetGroup)).toHaveLength(1);
    const internetRoutes = propsOf(template, 'AWS::EC2::Route').filter(
      (route) => route['GatewayId'] !== undefined,
    );
    // One default route per public subnet, none for the isolated ones.
    expect(internetRoutes).toHaveLength(2);
  });
});

describe('BaseStack database', () => {
  it('runs a small single-AZ PostgreSQL 16 that is not public and is encrypted', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      Engine: 'postgres',
      EngineVersion: Match.stringLikeRegexp('^16'),
      DBInstanceClass: 'db.t4g.micro',
      MultiAZ: false,
      PubliclyAccessible: false,
      StorageEncrypted: true,
      DBName: 'fitness_connect',
    });
  });

  it('keeps a snapshot when the stack is deleted', () => {
    template.hasResource('AWS::RDS::DBInstance', {
      DeletionPolicy: 'Snapshot',
    });
  });

  it('has no ingress rule of its own (the API stack opens port 5432 to the tasks)', () => {
    const groups = propsOf(template, 'AWS::EC2::SecurityGroup');
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) {
      expect(group['SecurityGroupIngress']).toBeUndefined();
    }
    template.resourceCountIs('AWS::EC2::SecurityGroupIngress', 0);
  });

  it('generates URL-safe credentials in Secrets Manager', () => {
    template.hasResourceProperties('AWS::SecretsManager::Secret', {
      GenerateSecretString: Match.objectLike({
        ExcludePunctuation: true,
        GenerateStringKey: 'password',
      }),
    });
  });
});

describe('BaseStack secrets', () => {
  it('generates a dev JWT signing secret of at least 32 characters', () => {
    template.hasResourceProperties('AWS::SecretsManager::Secret', {
      Name: 'fc-dev/jwt-dev-secret',
      GenerateSecretString: Match.objectLike({
        PasswordLength: 48,
        ExcludePunctuation: true,
      }),
    });
  });
});

describe('BaseStack registry and cluster', () => {
  it('has a scanned image repository that keeps only recent images', () => {
    template.hasResourceProperties('AWS::ECR::Repository', {
      RepositoryName: 'fc-dev-api',
      ImageScanningConfiguration: { ScanOnPush: true },
      LifecyclePolicy: Match.objectLike({
        LifecyclePolicyText: Match.stringLikeRegexp('"countNumber":10'),
      }),
    });
  });

  it('creates the ECS cluster', () => {
    template.hasResourceProperties('AWS::ECS::Cluster', {
      ClusterName: 'fc-dev',
    });
  });

  it('keeps logs for two weeks', () => {
    template.hasResourceProperties('AWS::Logs::LogGroup', {
      LogGroupName: '/fc/dev/api',
      RetentionInDays: 14,
    });
  });
});
