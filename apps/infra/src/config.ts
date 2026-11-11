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
