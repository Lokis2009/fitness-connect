import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import {
  Effect,
  OpenIdConnectProvider,
  PolicyStatement,
  Role,
  WebIdentityPrincipal,
  type IOpenIdConnectProvider,
} from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { resourceNames, type EnvConfig } from '../config';

export interface GithubStackProps extends StackProps {
  readonly config: EnvConfig;
}

const ISSUER = 'token.actions.githubusercontent.com';

/** GitHub OIDC trust and the role the deploy pipeline assumes. Deployed once by a human. */
export class GithubStack extends Stack {
  readonly deployRole: Role;

  constructor(scope: Construct, id: string, props: GithubStackProps) {
    super(scope, id, props);
    const { config } = props;
    const names = resourceNames(config, this.account);
    const prefix = `fc-${config.name}`;
    const { account, region } = this;

    const provider: IOpenIdConnectProvider =
      config.existingGithubOidcProviderArn
        ? OpenIdConnectProvider.fromOpenIdConnectProviderArn(
            this,
            'Provider',
            config.existingGithubOidcProviderArn,
          )
        : new OpenIdConnectProvider(this, 'Provider', {
            url: `https://${ISSUER}`,
            clientIds: ['sts.amazonaws.com'],
          });

    this.deployRole = new Role(this, 'DeployRole', {
      roleName: `${prefix}-github-deploy`,
      description: `Assumed by GitHub Actions jobs of ${config.githubRepo} in the ${config.githubEnvironment} environment`,
      maxSessionDuration: Duration.hours(1),
      assumedBy: new WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          [`${ISSUER}:aud`]: 'sts.amazonaws.com',
          [`${ISSUER}:sub`]: `repo:${config.githubRepo}:environment:${config.githubEnvironment}`,
        },
      }),
    });

    // Infrastructure changes go through the CDK bootstrap roles, which hold the broad permissions.
    this.allow('sts:AssumeRole', `arn:aws:iam::${account}:role/cdk-*`);
    this.allow(
      'ssm:GetParameter',
      `arn:aws:ssm:${region}:${account}:parameter/cdk-bootstrap/*`,
    );

    this.allow('ecr:GetAuthorizationToken', '*');
    this.deployRole.addToPolicy(
      new PolicyStatement({
        actions: [
          'ecr:BatchCheckLayerAvailability',
          'ecr:BatchGetImage',
          'ecr:CompleteLayerUpload',
          'ecr:GetDownloadUrlForLayer',
          'ecr:InitiateLayerUpload',
          'ecr:PutImage',
          'ecr:UploadLayerPart',
        ],
        resources: [
          `arn:aws:ecr:${region}:${account}:repository/${names.repositoryName}`,
        ],
      }),
    );

    this.allow('s3:ListBucket', `arn:aws:s3:::${names.bucketName}`);
    this.allow(
      ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
      `arn:aws:s3:::${names.bucketName}/*`,
    );
    this.allow(
      ['cloudfront:CreateInvalidation', 'cloudfront:GetInvalidation'],
      `arn:aws:cloudfront::${account}:distribution/*`,
    );

    // One-off migrate and seed tasks, and reading their output.
    this.allow(
      'ecs:RunTask',
      `arn:aws:ecs:${region}:${account}:task-definition/${names.taskFamilyPrefix}*:*`,
    );
    this.allow(['ecs:DescribeTasks', 'ecs:DescribeTaskDefinition'], '*');
    this.deployRole.addToPolicy(
      new PolicyStatement({
        actions: ['iam:PassRole'],
        resources: [`arn:aws:iam::${account}:role/${prefix}-*`],
        conditions: {
          StringEquals: { 'iam:PassedToService': 'ecs-tasks.amazonaws.com' },
        },
      }),
    );
    this.allow(
      'logs:GetLogEvents',
      `arn:aws:logs:${region}:${account}:log-group:${names.logGroupName}:*`,
    );

    new CfnOutput(this, 'DeployRoleArn', {
      value: this.deployRole.roleArn,
      description: 'Set as the AWS_ROLE_ARN variable of the GitHub environment',
    });
  }

  private allow(actions: string | string[], resource: string): void {
    this.deployRole.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: Array.isArray(actions) ? actions : [actions],
        resources: [resource],
      }),
    );
  }
}
