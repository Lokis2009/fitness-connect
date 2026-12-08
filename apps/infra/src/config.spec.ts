import { getEnvConfig, resourceNames } from './config';

describe('getEnvConfig', () => {
  it('returns the dev environment', () => {
    expect(getEnvConfig('dev')).toMatchObject({
      name: 'dev',
      githubEnvironment: 'dev',
    });
  });

  it('lists the known environments when the name is unknown', () => {
    expect(() => getEnvConfig('prod')).toThrow(
      'Unknown environment "prod". Known: dev',
    );
  });
});

describe('resourceNames', () => {
  const names = resourceNames(getEnvConfig('dev'), '111111111111');

  it('prefixes every name with the environment', () => {
    expect(names.clusterName).toBe('fc-dev');
    expect(names.repositoryName).toBe('fc-dev-api');
    expect(names.logGroupName).toBe('/fc/dev/api');
    expect(names.taskFamilyPrefix).toBe('fc-dev-');
  });

  it('makes the globally unique bucket name depend on account and region', () => {
    expect(names.bucketName).toBe('fc-dev-web-111111111111-eu-central-1');
  });
});
