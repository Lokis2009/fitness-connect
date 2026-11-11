import { Stack, type StackProps } from 'aws-cdk-lib';
import type { ApplicationLoadBalancer } from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import type { Construct } from 'constructs';
import type { EnvConfig } from '../config';
import type { BaseStack } from './base-stack';

export interface ApiStackProps extends StackProps {
  readonly config: EnvConfig;
  readonly base: BaseStack;
  /** Tag of the API image already pushed to the base stack's repository. */
  readonly imageTag: string;
}

/** Load balancer, task definitions (api, migrate, seed) and the Fargate service. */
export class ApiStack extends Stack {
  readonly loadBalancer!: ApplicationLoadBalancer;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    throw new Error('not implemented');
  }
}
