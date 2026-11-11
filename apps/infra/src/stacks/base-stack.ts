import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import {
  InstanceClass,
  InstanceSize,
  InstanceType,
  Peer,
  Port,
  SecurityGroup,
  SubnetType,
  Vpc,
} from 'aws-cdk-lib/aws-ec2';
import { Repository } from 'aws-cdk-lib/aws-ecr';
import { Cluster } from 'aws-cdk-lib/aws-ecs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import {
  Credentials,
  DatabaseInstance,
  DatabaseInstanceEngine,
  PostgresEngineVersion,
  StorageType,
} from 'aws-cdk-lib/aws-rds';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';
import {
  AwsCustomResource,
  AwsCustomResourcePolicy,
  PhysicalResourceId,
} from 'aws-cdk-lib/custom-resources';
import type { Construct } from 'constructs';
import { resourceNames, type EnvConfig } from '../config';

export interface BaseStackProps extends StackProps {
  readonly config: EnvConfig;
}

export const DATABASE_NAME = 'fitness_connect';
const DATABASE_USER = 'fitness';

/**
 * Network, image repository, database, secrets and the ECS cluster. Has no dependency on an image.
 * All security groups live here: CDK puts a rule in the stack of the group it belongs to, so a group
 * in another stack that referenced one of ours would create a dependency cycle.
 */
export class BaseStack extends Stack {
  readonly vpc: Vpc;
  readonly repository: Repository;
  readonly cluster: Cluster;
  readonly logGroup: LogGroup;
  readonly database: DatabaseInstance;
  readonly databaseSecurityGroup: SecurityGroup;
  readonly loadBalancerSecurityGroup: SecurityGroup;
  readonly taskSecurityGroup: SecurityGroup;
  readonly databaseSecret: Secret;
  readonly jwtDevSecret: Secret;

  constructor(scope: Construct, id: string, props: BaseStackProps) {
    super(scope, id, props);
    const { config } = props;
    const names = resourceNames(config, this.account);
    const prefix = `fc-${config.name}`;

    // Fixed zones keep synthesis free of account lookups. No NAT gateway: tasks use public subnets.
    this.vpc = new Vpc(this, 'Vpc', {
      availabilityZones: [`${config.region}a`, `${config.region}b`],
      natGateways: 0,
      subnetConfiguration: [
        { name: 'public', subnetType: SubnetType.PUBLIC, cidrMask: 24 },
        {
          name: 'isolated',
          subnetType: SubnetType.PRIVATE_ISOLATED,
          cidrMask: 24,
        },
      ],
    });

    this.repository = new Repository(this, 'Repository', {
      repositoryName: names.repositoryName,
      imageScanOnPush: true,
      lifecycleRules: [{ maxImageCount: 10 }],
      removalPolicy: RemovalPolicy.DESTROY,
      emptyOnDelete: true,
    });

    new CfnOutput(this, 'RepositoryUri', {
      value: this.repository.repositoryUri,
    });

    this.cluster = new Cluster(this, 'Cluster', {
      clusterName: names.clusterName,
      vpc: this.vpc,
    });

    this.logGroup = new LogGroup(this, 'LogGroup', {
      logGroupName: names.logGroupName,
      retention: RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // Punctuation is excluded so the password can sit in a URL without escaping.
    this.databaseSecret = new Secret(this, 'DatabaseSecret', {
      secretName: `${prefix}/database`,
      generateSecretString: {
        secretStringTemplate: JSON.stringify({ username: DATABASE_USER }),
        generateStringKey: 'password',
        excludePunctuation: true,
        passwordLength: 32,
      },
    });

    this.jwtDevSecret = new Secret(this, 'JwtDevSecret', {
      secretName: `${prefix}/jwt-dev-secret`,
      generateSecretString: {
        passwordLength: 48,
        excludePunctuation: true,
      },
    });

    this.databaseSecurityGroup = new SecurityGroup(
      this,
      'DatabaseSecurityGroup',
      {
        vpc: this.vpc,
        description: `${prefix} database`,
        allowAllOutbound: false,
      },
    );

    this.taskSecurityGroup = new SecurityGroup(this, 'TaskSecurityGroup', {
      vpc: this.vpc,
      description: `${prefix} API tasks`,
    });
    this.databaseSecurityGroup.addIngressRule(
      this.taskSecurityGroup,
      Port.tcp(5432),
      'API tasks',
    );

    // The id of this AWS-managed prefix list differs per region, so it is looked up at deploy time.
    const cloudFrontPrefixList = new AwsCustomResource(
      this,
      'CloudFrontPrefixList',
      {
        onUpdate: {
          service: 'EC2',
          action: 'describeManagedPrefixLists',
          parameters: {
            Filters: [
              {
                Name: 'prefix-list-name',
                Values: ['com.amazonaws.global.cloudfront.origin-facing'],
              },
            ],
          },
          physicalResourceId: PhysicalResourceId.of('cloudfront-prefix-list'),
        },
        policy: AwsCustomResourcePolicy.fromSdkCalls({
          resources: AwsCustomResourcePolicy.ANY_RESOURCE,
        }),
        installLatestAwsSdk: false,
      },
    );
    this.loadBalancerSecurityGroup = new SecurityGroup(
      this,
      'LoadBalancerSecurityGroup',
      {
        vpc: this.vpc,
        description: `${prefix} load balancer, CloudFront only`,
        allowAllOutbound: false,
      },
    );
    this.loadBalancerSecurityGroup.addIngressRule(
      Peer.prefixList(
        cloudFrontPrefixList.getResponseField('PrefixLists.0.PrefixListId'),
      ),
      Port.tcp(80),
      'CloudFront origin-facing addresses',
    );

    this.database = new DatabaseInstance(this, 'Database', {
      engine: DatabaseInstanceEngine.postgres({
        version: PostgresEngineVersion.VER_16,
      }),
      instanceType: InstanceType.of(InstanceClass.T4G, InstanceSize.MICRO),
      credentials: Credentials.fromSecret(this.databaseSecret),
      databaseName: DATABASE_NAME,
      vpc: this.vpc,
      vpcSubnets: { subnetType: SubnetType.PRIVATE_ISOLATED },
      securityGroups: [this.databaseSecurityGroup],
      multiAz: false,
      publiclyAccessible: false,
      storageEncrypted: true,
      storageType: StorageType.GP3,
      allocatedStorage: 20,
      backupRetention: Duration.days(1),
      deletionProtection: false,
      removalPolicy: RemovalPolicy.SNAPSHOT,
    });
  }
}
