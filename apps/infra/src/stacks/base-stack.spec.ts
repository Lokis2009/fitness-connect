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

  it('accepts connections on 5432 from the API tasks only', () => {
    const database = propsOf(template, 'AWS::EC2::SecurityGroup').find(
      (group) => group['GroupDescription'] === 'fc-dev database',
    );
    expect(database?.['SecurityGroupIngress']).toBeUndefined();
    template.resourceCountIs('AWS::EC2::SecurityGroupIngress', 2);
    template.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
      IpProtocol: 'tcp',
      FromPort: 5432,
      ToPort: 5432,
      SourceSecurityGroupId: Match.anyValue(),
    });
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

describe('BaseStack load balancer access', () => {
  it('admits only CloudFront on port 80', () => {
    template.hasResourceProperties('AWS::EC2::SecurityGroupIngress', {
      IpProtocol: 'tcp',
      FromPort: 80,
      ToPort: 80,
      SourcePrefixListId: Match.anyValue(),
    });
    const groups = propsOf(template, 'AWS::EC2::SecurityGroup');
    for (const group of groups) {
      expect(JSON.stringify(group['SecurityGroupIngress'] ?? [])).not.toContain(
        '0.0.0.0/0',
      );
    }
    expect(
      propsOf(template, 'AWS::EC2::SecurityGroupIngress').map(
        (r) => r['CidrIp'],
      ),
    ).not.toContain('0.0.0.0/0');
  });

  it('looks up the CloudFront origin-facing prefix list instead of hard-coding its id', () => {
    expect(JSON.stringify(template.toJSON())).toContain(
      'com.amazonaws.global.cloudfront.origin-facing',
    );
  });
});

describe('BaseStack secrets', () => {
  it('generates a dev JWT signing secret of at least 32 characters', () => {
    template.hasResourceProperties('AWS::SecretsManager::Secret', {
      GenerateSecretString: Match.objectLike({
        PasswordLength: 48,
        ExcludePunctuation: true,
      }),
    });
  });

  it('lets AWS name the secrets, so a destroyed environment can be created again', () => {
    // A deleted secret keeps its name reserved for the recovery window.
    const secrets = propsOf(template, 'AWS::SecretsManager::Secret');
    expect(secrets).toHaveLength(2);
    for (const secret of secrets) {
      expect(secret['Name']).toBeUndefined();
    }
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

  it('exports the repository URI for the image push', () => {
    template.hasOutput('RepositoryUri', {});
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
