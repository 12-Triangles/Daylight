// Proves `npm run compat` still catches the Chrome 111 bans listed in CLAUDE.md.
import { ESLint } from 'eslint';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';

const boardFile = 'apps/board/src/compat-fixture'; // under apps/board so .browserslistrc applies

async function lintTs(code: string): Promise<number> {
  const eslint = new ESLint({ overrideConfigFile: 'eslint.compat.config.js' });
  const [result] = await eslint.lintText(code, { filePath: `${boardFile}.ts` });
  return result?.errorCount ?? 0;
}

async function lintCss(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, codeFilename: `${boardFile}.css` });
  return results.flatMap((r) => r.warnings.map((w) => w.text));
}

// The first ESLint run loads the config and plugins cold, which can pass 5s under a full parallel
// `npm test`.
describe('compat (Chrome 111)', { timeout: 30_000 }, () => {
  it.each([
    'Object.groupBy([1], (x) => x);',
    'Promise.withResolvers();',
    'new Set([1]).union(new Set([2]));',
    'document.body.showPopover();',
    'const t = `<div popover>x</div>`;',
  ])('rejects %s', async (code) => {
    expect(await lintTs(code)).toBeGreaterThan(0);
  });

  it.each([
    '<script lang="ts">Object.groupBy([1], (x) => x);</script>',
    '<div popover>x</div>',
    '<button onclick={(e) => e.currentTarget.showPopover()}>x</button>',
  ])('rejects %s in a component', async (code) => {
    const eslint = new ESLint({ overrideConfigFile: 'eslint.compat.config.js' });
    const [result] = await eslint.lintText(code, { filePath: `${boardFile}.svelte` });
    expect(result?.errorCount).toBeGreaterThan(0);
  });

  it('allows Chrome 111 code', async () => {
    expect(await lintTs('const s = new Set([1]); s.has(1); [1].at(-1); structuredClone({});')).toBe(
      0,
    );
  });

  it.each([
    ['nesting', '.a { color: red; .b { color: blue; } }', 'css-nesting'],
    ['subgrid', '.g { display: grid; grid-template-columns: subgrid; }', 'css-subgrid'],
  ])('rejects CSS %s', async (_name, code, feature) => {
    expect((await lintCss(code)).join('\n')).toContain(feature);
  });

  it('allows plain CSS', async () => {
    expect(await lintCss('@media (min-width: 10px) { .a { display: grid; gap: 8px; } }')).toEqual(
      [],
    );
  });
});
