import { App } from 'aws-cdk-lib';
import { getEnvConfig } from './config';
import { ApiStack } from './stacks/api-stack';
import { BaseStack } from './stacks/base-stack';
import { GithubStack } from './stacks/github-stack';
import { WebStack } from './stacks/web-stack';

const app = new App();
const config = getEnvConfig(String(app.node.tryGetContext('env') ?? 'dev'));
const imageTag = String(app.node.tryGetContext('imageTag') ?? 'unset');
const env = {
  account: process.env['CDK_DEFAULT_ACCOUNT'],
  region: config.region,
};

new GithubStack(app, `fc-${config.name}-github`, { env, config });
const base = new BaseStack(app, `fc-${config.name}-base`, { env, config });
const api = new ApiStack(app, `fc-${config.name}-api`, {
  env,
  config,
  base,
  imageTag,
});
new WebStack(app, `fc-${config.name}-web`, { env, config, api });
