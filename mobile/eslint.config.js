// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // src/components/rx is vendored Reacticx code, kept close to upstream.
    ignores: ['dist/*', 'src/components/rx/*'],
  },
]);
