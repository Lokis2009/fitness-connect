import { App } from 'aws-cdk-lib';
import { getEnvConfig } from './config';
import { ApiStack } from './stacks/api-stack';
import { BaseStack } from './stacks/base-stack';
import { GithubStack } from './stacks/github-stack';
import { WebStack } from './stacks/web-stack';

const app = new App();
const config = getEnvConfig(String(app.node.tryGetContext('env') ?? 'dev'));
// The pipeline sets IMAGE_TAG to the commit it pushed; stacks that do not deploy the API ignore it.
const imageTag = process.env['IMAGE_TAG'] ?? 'unset';
// Region only: with a concrete account too, constructs such as Vpc trigger context lookups, which
// need credentials and write cdk.context.json. The account comes from the credentials at deploy time.
const env = { region: config.region };

new GithubStack(app, `fc-${config.name}-github`, { env, config });
const base = new BaseStack(app, `fc-${config.name}-base`, { env, config });
const api = new ApiStack(app, `fc-${config.name}-api`, {
  env,
  config,
  base,
  imageTag,
});
new WebStack(app, `fc-${config.name}-web`, { env, config, api });
