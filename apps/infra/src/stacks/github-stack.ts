import { Stack, type StackProps } from 'aws-cdk-lib';
import type { Role } from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import type { EnvConfig } from '../config';

export interface GithubStackProps extends StackProps {
  readonly config: EnvConfig;
}

/** GitHub OIDC trust and the role the deploy pipeline assumes. Deployed once by a human. */
export class GithubStack extends Stack {
  readonly deployRole!: Role;

  constructor(scope: Construct, id: string, props: GithubStackProps) {
    super(scope, id, props);
    throw new Error('not implemented');
  }
}
