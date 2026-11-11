import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { getEnvConfig } from '../config';
import { propsOf } from '../testing/template';
import { ApiStack } from './api-stack';
import { BaseStack } from './base-stack';
import { WEB_APPS, WebStack } from './web-stack';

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
  const web = new WebStack(app, 'web', { env, config, api });
  template = Template.fromStack(web);
});

describe('WebStack bucket', () => {
  it('is private, encrypted and TLS only', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketName: 'fc-dev-web-111111111111-eu-central-1',
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
      BucketEncryption: Match.anyValue(),
    });
    template.hasResourceProperties('AWS::S3::BucketPolicy', {
      PolicyDocument: Match.objectLike({
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny',
            Condition: { Bool: { 'aws:SecureTransport': 'false' } },
          }),
        ]),
      }),
    });
  });

  it('is reachable only through CloudFront origin access control', () => {
    template.resourceCountIs(
      'AWS::CloudFront::OriginAccessControl',
      WEB_APPS.length,
    );
  });
});

describe('WebStack distributions', () => {
  it('creates one distribution per app', () => {
    template.resourceCountIs('AWS::CloudFront::Distribution', WEB_APPS.length);
  });

  it('serves each app from its own folder in the bucket', () => {
    const paths = propsOf(template, 'AWS::CloudFront::Distribution').flatMap(
      (d) =>
        d['DistributionConfig'].Origins.map(
          (o: { OriginPath?: string }) => o.OriginPath,
        ),
    );
    for (const app of WEB_APPS) {
      expect(paths).toContain(`/${app}`);
    }
  });

  it('sends /api/* to the load balancer over HTTP without caching', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CacheBehaviors: [
          Match.objectLike({
            PathPattern: '/api/*',
            AllowedMethods: [
              'GET',
              'HEAD',
              'OPTIONS',
              'PUT',
              'PATCH',
              'POST',
              'DELETE',
            ],
            ViewerProtocolPolicy: 'redirect-to-https',
          }),
        ],
        Origins: Match.arrayWith([
          Match.objectLike({
            CustomOriginConfig: Match.objectLike({
              OriginProtocolPolicy: 'http-only',
            }),
          }),
        ]),
      }),
    });
  });

  it('does not use custom error responses, which would also rewrite API errors', () => {
    for (const distribution of propsOf(
      template,
      'AWS::CloudFront::Distribution',
    )) {
      expect(
        distribution['DistributionConfig'].CustomErrorResponses,
      ).toBeUndefined();
    }
  });

  it('forces HTTPS and serves index.html at the root', () => {
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        DefaultRootObject: 'index.html',
        DefaultCacheBehavior: Match.objectLike({
          ViewerProtocolPolicy: 'redirect-to-https',
        }),
      }),
    });
  });
});

describe('WebStack functions', () => {
  function functionCode(namePart: string): string {
    const match = propsOf(template, 'AWS::CloudFront::Function').find((f) =>
      String(f['Name']).includes(namePart),
    );
    expect(match).toBeDefined();
    return String(match?.['FunctionCode']);
  }

  it('rewrites paths without a file extension to index.html for single page apps', () => {
    const code = functionCode('spa');
    expect(code).toContain('/index.html');
  });

  it('strips the /api prefix before the request reaches the API', () => {
    const code = functionCode('api');
    expect(code).toMatch(/\^\\\/api/);
  });
});

describe('WebStack outputs', () => {
  it('exports the bucket and every distribution for the pipeline', () => {
    template.hasOutput('BucketName', {});
    for (const prefix of ['ClientWeb', 'TrainerWeb', 'AdminWeb']) {
      template.hasOutput(`${prefix}DistributionId`, {});
      template.hasOutput(`${prefix}Url`, {});
    }
  });
});
