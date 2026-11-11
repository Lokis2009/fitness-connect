import { CfnOutput, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  Function as CloudFrontFunction,
  FunctionCode,
  FunctionEventType,
  FunctionRuntime,
  OriginProtocolPolicy,
  OriginRequestPolicy,
  PriceClass,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import {
  BlockPublicAccess,
  Bucket,
  BucketEncryption,
} from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import { resourceNames, type EnvConfig } from '../config';
import type { ApiStack } from './api-stack';

/** Names of the Angular apps, also the folder of each app in the bucket. */
export const WEB_APPS = ['client-web', 'trainer-web', 'admin-web'] as const;
export type WebApp = (typeof WEB_APPS)[number];

export interface WebStackProps extends StackProps {
  readonly config: EnvConfig;
  readonly api: ApiStack;
}

// Paths without a file extension are client-side routes. Rewriting them here, on the static behavior
// only, avoids CloudFront error pages, which would also turn API 404s into index.html.
const SPA_REWRITE = `function handler(event) {
  var request = event.request;
  var lastSegment = request.uri.split('/').pop();
  if (lastSegment.indexOf('.') === -1) {
    request.uri = '/index.html';
  }
  return request;
}`;

// The apps call /api/v1/...; the API serves /v1/....
const API_PREFIX_STRIP = `function handler(event) {
  var request = event.request;
  request.uri = request.uri.replace(/^\\/api/, '') || '/';
  return request;
}`;

/** "client-web" becomes "ClientWeb", the prefix of that app's stack outputs. */
function pascalCase(app: WebApp): string {
  return app
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

/** Static hosting for the three apps plus the `/api` route to the load balancer. */
export class WebStack extends Stack {
  readonly bucket: Bucket;
  readonly distributions: Record<WebApp, Distribution>;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    const { config, api } = props;
    const names = resourceNames(config, this.account);
    const prefix = `fc-${config.name}`;

    this.bucket = new Bucket(this, 'Bucket', {
      bucketName: names.bucketName,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const spaRewrite = new CloudFrontFunction(this, 'SpaRewrite', {
      functionName: `${prefix}-spa-rewrite`,
      runtime: FunctionRuntime.JS_2_0,
      code: FunctionCode.fromInline(SPA_REWRITE),
    });
    const apiPrefixStrip = new CloudFrontFunction(this, 'ApiPrefixStrip', {
      functionName: `${prefix}-api-strip`,
      runtime: FunctionRuntime.JS_2_0,
      code: FunctionCode.fromInline(API_PREFIX_STRIP),
    });

    this.distributions = Object.fromEntries(
      WEB_APPS.map((app) => [
        app,
        new Distribution(this, `${pascalCase(app)}Distribution`, {
          comment: `${prefix} ${app}`,
          defaultRootObject: 'index.html',
          priceClass: PriceClass.PRICE_CLASS_100,
          defaultBehavior: {
            origin: S3BucketOrigin.withOriginAccessControl(this.bucket, {
              originPath: `/${app}`,
            }),
            viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
            cachePolicy: CachePolicy.CACHING_OPTIMIZED,
            functionAssociations: [
              {
                function: spaRewrite,
                eventType: FunctionEventType.VIEWER_REQUEST,
              },
            ],
          },
          additionalBehaviors: {
            '/api/*': {
              origin: new HttpOrigin(api.loadBalancer.loadBalancerDnsName, {
                protocolPolicy: OriginProtocolPolicy.HTTP_ONLY,
              }),
              allowedMethods: AllowedMethods.ALLOW_ALL,
              viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
              cachePolicy: CachePolicy.CACHING_DISABLED,
              originRequestPolicy:
                OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
              functionAssociations: [
                {
                  function: apiPrefixStrip,
                  eventType: FunctionEventType.VIEWER_REQUEST,
                },
              ],
            },
          },
        }),
      ]),
    ) as Record<WebApp, Distribution>;

    new CfnOutput(this, 'BucketName', { value: this.bucket.bucketName });
    for (const app of WEB_APPS) {
      const distribution = this.distributions[app];
      new CfnOutput(this, `${pascalCase(app)}DistributionId`, {
        value: distribution.distributionId,
      });
      new CfnOutput(this, `${pascalCase(app)}Url`, {
        value: `https://${distribution.distributionDomainName}`,
      });
    }
  }
}
