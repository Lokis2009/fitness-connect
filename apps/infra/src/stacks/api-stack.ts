import { CfnOutput, Duration, Fn, Stack, type StackProps } from 'aws-cdk-lib';
import { SubnetType } from 'aws-cdk-lib/aws-ec2';
import {
  ContainerImage,
  FargateService,
  FargateTaskDefinition,
  LogDrivers,
  Secret as EcsSecret,
  type ContainerDefinitionOptions,
} from 'aws-cdk-lib/aws-ecs';
import {
  ApplicationLoadBalancer,
  ApplicationProtocol,
} from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import type { Construct } from 'constructs';
import { resourceNames, type EnvConfig } from '../config';
import { DATABASE_NAME, type BaseStack } from './base-stack';

export interface ApiStackProps extends StackProps {
  readonly config: EnvConfig;
  readonly base: BaseStack;
  /** Tag of the API image already pushed to the base stack's repository. */
  readonly imageTag: string;
}

const API_PORT = 3000;

/** Load balancer, task definitions (api, migrate, seed) and the Fargate service. */
export class ApiStack extends Stack {
  readonly loadBalancer: ApplicationLoadBalancer;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    const { config, base, imageTag } = props;
    const names = resourceNames(config, this.account);

    this.loadBalancer = new ApplicationLoadBalancer(this, 'LoadBalancer', {
      vpc: base.vpc,
      internetFacing: true,
      vpcSubnets: { subnetType: SubnetType.PUBLIC },
      securityGroup: base.loadBalancerSecurityGroup,
    });

    const image = ContainerImage.fromEcrRepository(base.repository, imageTag);
    const databaseEnvironment = {
      NODE_ENV: 'development',
      DB_NAME: DATABASE_NAME,
      DB_HOST: base.database.dbInstanceEndpointAddress,
      DB_PORT: base.database.dbInstanceEndpointPort,
    };
    const databaseSecrets = {
      DB_USER: EcsSecret.fromSecretsManager(base.databaseSecret, 'username'),
      DB_PASSWORD: EcsSecret.fromSecretsManager(
        base.databaseSecret,
        'password',
      ),
    };

    const taskDefinition = (
      kind: 'api' | 'migrate' | 'seed',
      options: Partial<ContainerDefinitionOptions>,
    ): FargateTaskDefinition => {
      const definition = new FargateTaskDefinition(
        this,
        `${kind}TaskDefinition`,
        {
          family: `${names.taskFamilyPrefix}${kind}`,
          cpu: 256,
          memoryLimitMiB: 512,
        },
      );
      definition.addContainer(kind, {
        image,
        logging: LogDrivers.awsLogs({
          logGroup: base.logGroup,
          streamPrefix: kind,
        }),
        ...options,
        environment: { ...databaseEnvironment, ...options.environment },
        secrets: { ...databaseSecrets, ...options.secrets },
      });
      return definition;
    };

    const apiTask = taskDefinition('api', {
      environment: { API_PORT: String(API_PORT) },
      secrets: {
        JWT_DEV_SECRET: EcsSecret.fromSecretsManager(base.jwtDevSecret),
      },
      portMappings: [{ containerPort: API_PORT }],
    });
    taskDefinition('migrate', { command: ['node', 'migrate.js'] });
    taskDefinition('seed', { command: ['node', 'seed.js'] });

    const service = new FargateService(this, 'Service', {
      cluster: base.cluster,
      serviceName: `${names.taskFamilyPrefix}api`,
      taskDefinition: apiTask,
      desiredCount: 1,
      assignPublicIp: true,
      vpcSubnets: { subnetType: SubnetType.PUBLIC },
      securityGroups: [base.taskSecurityGroup],
      circuitBreaker: { enable: true, rollback: true },
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      healthCheckGracePeriod: Duration.seconds(60),
    });

    this.loadBalancer
      .addListener('Http', {
        port: 80,
        protocol: ApplicationProtocol.HTTP,
        open: false,
      })
      .addTargets('Api', {
        port: API_PORT,
        protocol: ApplicationProtocol.HTTP,
        targets: [service],
        healthCheck: {
          path: '/v1/health',
          healthyHttpCodes: '200',
          interval: Duration.seconds(30),
        },
        deregistrationDelay: Duration.seconds(10),
      });

    new CfnOutput(this, 'ClusterName', { value: base.cluster.clusterName });
    new CfnOutput(this, 'ServiceName', { value: service.serviceName });
    new CfnOutput(this, 'TaskSubnets', {
      value: Fn.join(
        ',',
        base.vpc.publicSubnets.map((subnet) => subnet.subnetId),
      ),
    });
    new CfnOutput(this, 'TaskSecurityGroup', {
      value: base.taskSecurityGroup.securityGroupId,
    });
    new CfnOutput(this, 'MigrateTaskFamily', {
      value: `${names.taskFamilyPrefix}migrate`,
    });
    new CfnOutput(this, 'SeedTaskFamily', {
      value: `${names.taskFamilyPrefix}seed`,
    });
    new CfnOutput(this, 'LoadBalancerDnsName', {
      value: this.loadBalancer.loadBalancerDnsName,
    });
  }
}
