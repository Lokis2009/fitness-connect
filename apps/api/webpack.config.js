const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

module.exports = {
  output: {
    path: join(__dirname, '../../dist/apps/api'),
    clean: true,
    ...(process.env.NODE_ENV !== 'production' && {
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: [
        './src/assets',
        // The container runs migrations from the built output (MIGRATIONS_FOLDER points here).
        {
          glob: '**/*',
          input: '../../libs/backend/database/migrations',
          output: 'migrations',
        },
      ],
      // One-off commands run from the same image as the API: `node migrate.js` and `node seed.js`.
      additionalEntryPoints: [
        {
          entryName: 'migrate',
          entryPath: 'libs/backend/database/src/cli/migrate.ts',
        },
        {
          entryName: 'seed',
          entryPath: 'libs/backend/database/src/cli/seed.ts',
        },
      ],
      optimization: false,
      outputHashing: 'none',
      generatePackageJson: true,
      sourceMap: true,
    }),
  ],
};
