// `npm run compat`: the board must run on Chrome 111 (frozen Android 10 WebView).
// eslint-plugin-compat checks web APIs against apps/board/.browserslistrc; the explicit
// bans below cover JS built-ins it misses. The board tsconfig's `lib: ES2023` is a
// second guard: newer built-ins fail typecheck. CSS is checked by stylelint (.stylelintrc.json).
import tseslint from 'typescript-eslint';
import compat from 'eslint-plugin-compat';
import svelte from 'eslint-plugin-svelte';

const newSetMethods = [
  'union',
  'intersection',
  'difference',
  'symmetricDifference',
  'isSubsetOf',
  'isSupersetOf',
  'isDisjointFrom',
];

export default tseslint.config(
  // Parse .svelte files (markup included) so the bans below reach components too.
  ...svelte.configs.base,
  {
    files: ['**/*.svelte'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  { files: ['**/*.ts', '**/*.js'], languageOptions: { parser: tseslint.parser } },
  {
    files: ['**/*.ts', '**/*.js', '**/*.svelte'],
    ignores: ['**/*.test.ts'],
    plugins: { compat },
    settings: { polyfills: [] },
    rules: {
      'compat/compat': 'error',
      'no-restricted-properties': [
        'error',
        { object: 'Object', property: 'groupBy', message: 'Not in Chrome 111.' },
        { object: 'Map', property: 'groupBy', message: 'Not in Chrome 111.' },
        { object: 'Promise', property: 'withResolvers', message: 'Not in Chrome 111.' },
        { object: 'Array', property: 'fromAsync', message: 'Not in Chrome 111.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          // `z.union` (zod) shares the name; the board/shared `lib: ES2023` still types out real Set methods.
          selector: `CallExpression > MemberExpression.callee[object.name!='z'] > Identifier.property[name=/^(${newSetMethods.join('|')})$/]`,
          message: 'Set methods are not in Chrome 111; polyfill or rewrite.',
        },
        {
          selector:
            'MemberExpression > Identifier.property[name=/^(showPopover|hidePopover|togglePopover)$/]',
          message: 'Popover API is not in Chrome 111.',
        },
        {
          selector: 'Literal[value=/\\spopover(=|\\s|>)|:popover-open/]',
          message: 'Popover API is not in Chrome 111.',
        },
        {
          selector: 'TemplateElement[value.raw=/\\spopover(=|\\s|>)|:popover-open/]',
          message: 'Popover API is not in Chrome 111.',
        },
        {
          selector: 'SvelteAttribute[key.name=/^popover/]',
          message: 'Popover API is not in Chrome 111.',
        },
      ],
    },
  },
);
