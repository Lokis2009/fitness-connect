import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { getEnvConfig, type EnvConfig } from '../config';
import { GithubStack } from './github-stack';

const env = { account: '111111111111', region: 'eu-central-1' };

function synth(config: EnvConfig = getEnvConfig('dev')): Template {
  const stack = new GithubStack(new App(), 'github', { env, config });
  return Template.fromStack(stack);
}

describe('GithubStack', () => {
  it('creates the GitHub OIDC provider when the account has none', () => {
    synth().hasResourceProperties('Custom::AWSCDKOpenIdConnectProvider', {
      Url: 'https://token.actions.githubusercontent.com',
      ClientIDList: ['sts.amazonaws.com'],
    });
  });

  it('reuses an existing provider instead of creating a second one', () => {
    const template = synth({
      ...getEnvConfig('dev'),
      existingGithubOidcProviderArn:
        'arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com',
    });
    template.resourceCountIs('Custom::AWSCDKOpenIdConnectProvider', 0);
    template.hasResourceProperties('AWS::IAM::Role', {
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: [
          Match.objectLike({
            Principal: {
              Federated:
                'arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com',
            },
          }),
        ],
      }),
    });
  });

  it('only lets the dev environment of this repository assume the deploy role', () => {
    synth().hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'fc-dev-github-deploy',
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: [
          Match.objectLike({
            Action: 'sts:AssumeRoleWithWebIdentity',
            Condition: {
              StringEquals: {
                'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
                'token.actions.githubusercontent.com:sub':
                  'repo:Lokis2009/fitness-connect:environment:dev',
              },
            },
          }),
        ],
      }),
    });
  });

  it('may assume the CDK bootstrap roles to deploy stacks', () => {
    synth().hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: 'sts:AssumeRole',
            Effect: 'Allow',
            Resource: 'arn:aws:iam::111111111111:role/cdk-*',
          }),
        ]),
      }),
    });
  });

  it('may push images only to the API repository', () => {
    const policies = synth().findResources('AWS::IAM::Policy');
    const statements = JSON.stringify(policies);
    expect(statements).toContain('ecr:PutImage');
    expect(statements).toContain(
      'arn:aws:ecr:eu-central-1:111111111111:repository/fc-dev-api',
    );
    expect(statements).not.toMatch(/"ecr:\*"/);
  });

  it('may sync the web bucket, invalidate CloudFront and run one-off ECS tasks', () => {
    const statements = JSON.stringify(
      synth().findResources('AWS::IAM::Policy'),
    );
    expect(statements).toContain('s3:PutObject');
    expect(statements).toContain('fc-dev-web-111111111111-eu-central-1');
    expect(statements).toContain('cloudfront:CreateInvalidation');
    expect(statements).toContain('ecs:RunTask');
    expect(statements).toContain('task-definition/fc-dev-*');
    expect(statements).toContain('iam:PassRole');
  });

  it('exports the role ARN for the GitHub environment variable', () => {
    synth().hasOutput('DeployRoleArn', {});
  });
});
