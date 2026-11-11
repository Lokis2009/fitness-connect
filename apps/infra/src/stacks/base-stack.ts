import { Stack, type StackProps } from 'aws-cdk-lib';
import type { SecurityGroup, Vpc } from 'aws-cdk-lib/aws-ec2';
import type { Repository } from 'aws-cdk-lib/aws-ecr';
import type { Cluster } from 'aws-cdk-lib/aws-ecs';
import type { DatabaseInstance } from 'aws-cdk-lib/aws-rds';
import type { ISecret } from 'aws-cdk-lib/aws-secretsmanager';
import type { Construct } from 'constructs';
import type { EnvConfig } from '../config';

export interface BaseStackProps extends StackProps {
  readonly config: EnvConfig;
}

/** Network, image repository, database, secrets and the ECS cluster. Has no dependency on an image. */
export class BaseStack extends Stack {
  readonly vpc!: Vpc;
  readonly repository!: Repository;
  readonly cluster!: Cluster;
  readonly database!: DatabaseInstance;
  readonly databaseSecurityGroup!: SecurityGroup;
  readonly databaseSecret!: ISecret;
  readonly jwtDevSecret!: ISecret;

  constructor(scope: Construct, id: string, props: BaseStackProps) {
    super(scope, id, props);
    throw new Error('not implemented');
  }
}
