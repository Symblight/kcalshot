import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

export default defineConfig([
  globalIgnores(['dist/', 'data/', 'test-results/', 'playwright-report/']),
  js.configs.recommended,
  { files: ['**/*.js'], ignores: ['web/**'], languageOptions: { globals: globals.node } },
  { files: ['web/**/*.js'], languageOptions: { globals: globals.browser } },
]);
