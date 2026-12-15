import { MIGRATIONS_FOLDER, resolveMigrationsFolder } from './migrate';

describe('resolveMigrationsFolder', () => {
  it('uses the committed migrations next to the source by default', () => {
    expect(resolveMigrationsFolder({})).toBe(MIGRATIONS_FOLDER);
    expect(MIGRATIONS_FOLDER).toMatch(/libs\/backend\/database\/migrations$/);
  });

  it('uses MIGRATIONS_FOLDER from the environment when set', () => {
    expect(
      resolveMigrationsFolder({ MIGRATIONS_FOLDER: '/app/migrations' }),
    ).toBe('/app/migrations');
  });

  it('ignores an empty MIGRATIONS_FOLDER', () => {
    expect(resolveMigrationsFolder({ MIGRATIONS_FOLDER: '' })).toBe(
      MIGRATIONS_FOLDER,
    );
  });
});
