import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import svelte from 'eslint-plugin-svelte';

const boardSource = 'apps/board/src';
const boardCode = '**/*.{ts,js,svelte}';

function restrictImports(files, patterns, ignores = []) {
  return {
    files,
    ignores,
    rules: { 'no-restricted-imports': ['error', { patterns }] },
  };
}

const pages = {
  regex: '(?:^|/)pages(?:/|$)',
  message: 'Only App.svelte may import board pages.',
};

const pageState = {
  regex: '(?:^|/)firebase(?:[./-]|$)|(?:^|/)app/(?![^/]+-logic(?:\\.ts)?$|format(?:\\.ts)?$)',
  message:
    'Read app state and perform domain actions in the page. Pass values and callbacks to UI.',
};

const primitiveState = {
  regex: '(?:^|/)(?:app(?:/|$)|firebase(?:[./-]|$))',
  message: 'Use props to keep primitives independent of the app.',
};

function higherLevels(levels) {
  return {
    regex: `(?:^|/)(?:${levels.join('|')})(?:/|$)`,
    message: 'Import from a lower Atomic Design level.',
  };
}

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/',
      '**/dist/',
      '**/lib/',
      'test-results/',
      'playwright-report/',
      '.claude/',
      '.impeccable/',
      'design/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { languageOptions: { globals: { ...globals.node } } },
  ...svelte.configs.recommended,
  { files: ['apps/board/src/**'], languageOptions: { globals: { ...globals.browser } } },
  {
    // Svelte components and rune modules (`.svelte.ts`) carry TypeScript.
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
    // Svelte trims whitespace at the edges of an element, so `{' '}` is how a space survives there.
    rules: { 'svelte/no-useless-mustaches': 'off' },
  },
  restrictImports([`${boardSource}/${boardCode}`], [pages], [`${boardSource}/app/App.svelte`]),
  restrictImports(
    [`${boardSource}/ui/atoms/${boardCode}`],
    [
      pages,
      primitiveState,
      higherLevels(['molecules', 'organisms', 'templates']),
      {
        regex: '^@daylight/',
        message: 'Atoms receive display values as props.',
      },
    ],
  ),
  restrictImports(
    [`${boardSource}/ui/molecules/${boardCode}`],
    [
      pages,
      primitiveState,
      higherLevels(['molecules', 'organisms', 'templates']),
      { regex: '^\\./', message: 'Molecules compose atoms.' },
    ],
  ),
  restrictImports(
    [`${boardSource}/ui/organisms/${boardCode}`],
    [pages, pageState, higherLevels(['templates'])],
  ),
  restrictImports([`${boardSource}/ui/templates/${boardCode}`], [pages, pageState]),
  restrictImports(
    [`${boardSource}/pages/${boardCode}`],
    [pages, { regex: '^\\./', message: pages.message }],
  ),
  prettier,
  ...svelte.configs.prettier,
);
