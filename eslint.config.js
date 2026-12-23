import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const noVision = {
  group: ['**/vision/**', '**/vision'],
  message: 'Games receive PlayerInput only. Do not import from vision/.',
};
const noThree = {
  group: ['three', 'three/**', '**/render/**'],
  message: 'Game rules must stay free of 3D code. Put it in the view.',
};

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'public', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', fetch: 'readonly' } },
  },
  {
    files: ['src/games/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noVision] }] },
  },
  {
    files: ['src/games/**/rules.ts', 'src/games/**/rules/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [noVision, noThree] }] },
  },
);
