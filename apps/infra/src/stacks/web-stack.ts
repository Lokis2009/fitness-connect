import { Stack, type StackProps } from 'aws-cdk-lib';
import type { Distribution } from 'aws-cdk-lib/aws-cloudfront';
import type { Bucket } from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';
import type { EnvConfig } from '../config';
import type { ApiStack } from './api-stack';

/** Names of the Angular apps, also the folder of each app in the bucket. */
export const WEB_APPS = ['client-web', 'trainer-web', 'admin-web'] as const;
export type WebApp = (typeof WEB_APPS)[number];

export interface WebStackProps extends StackProps {
  readonly config: EnvConfig;
  readonly api: ApiStack;
}

/** Static hosting for the three apps plus the `/api` route to the load balancer. */
export class WebStack extends Stack {
  readonly bucket!: Bucket;
  readonly distributions!: Record<WebApp, Distribution>;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    throw new Error('not implemented');
  }
}
