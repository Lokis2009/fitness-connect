/** Everything that differs between environments. Staging and production add entries here. */
export interface EnvConfig {
  /** Short name used in stack and resource names, for example `dev`. */
  readonly name: string;
  readonly region: string;
  /** GitHub repository allowed to deploy, as `owner/name`. */
  readonly githubRepo: string;
  /** GitHub environment whose jobs may assume the deploy role. */
  readonly githubEnvironment: string;
  /** Set when the account already has the GitHub OIDC provider (an account can only have one). */
  readonly existingGithubOidcProviderArn?: string;
}

export const ENVIRONMENTS: Record<string, EnvConfig> = {
  dev: {
    name: 'dev',
    region: 'eu-central-1',
    githubRepo: 'Lokis2009/fitness-connect',
    githubEnvironment: 'dev',
  },
};

/** Names that more than one stack (or the pipeline role's permissions) must agree on. */
export interface ResourceNames {
  readonly clusterName: string;
  readonly repositoryName: string;
  readonly bucketName: string;
  readonly logGroupName: string;
  /** Every ECS task definition family of the environment starts with this. */
  readonly taskFamilyPrefix: string;
}

/** Derives the shared resource names of an environment. Bucket names are global, so they include the account. */
export function resourceNames(
  config: EnvConfig,
  account: string,
): ResourceNames {
  const prefix = `fc-${config.name}`;
  return {
    clusterName: prefix,
    repositoryName: `${prefix}-api`,
    bucketName: `${prefix}-web-${account}-${config.region}`,
    logGroupName: `/fc/${config.name}/api`,
    taskFamilyPrefix: `${prefix}-`,
  };
}

/** Returns the config for `name`, or throws listing the known names. */
export function getEnvConfig(name: string): EnvConfig {
  const config = ENVIRONMENTS[name];
  if (!config) {
    throw new Error(
      `Unknown environment "${name}". Known: ${Object.keys(ENVIRONMENTS).join(', ')}`,
    );
  }
  return config;
}
