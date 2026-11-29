import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readdirSync } from 'node:fs';

test('the development pattern catalog covers every component at both scales and themes @ui', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('http://localhost:4311/#/__patterns');
  await expect(page.getByRole('heading', { name: 'Daylight patterns' })).toBeVisible();

  const picker = page.getByRole('combobox', { name: 'Pattern', exact: true });
  for (const [label, directory] of [
    ['Atoms', 'atoms'],
    ['Molecules', 'molecules'],
    ['Organisms', 'organisms'],
  ]) {
    const files = readdirSync(`apps/board/src/ui/${directory}`)
      .filter((file) => file.endsWith('.svelte'))
      .map((file) => file.replace(/\.svelte$/, ''))
      .sort();
    const options = (
      await picker.locator(`optgroup[label="${label}"] option`).allTextContents()
    ).sort();
    expect(options).toEqual(files);
    for (const name of files) {
      await picker.selectOption(name);
      await expect(
        page.getByRole('region', { name, exact: true }).locator('.preview > *').first(),
      ).toBeAttached();
    }
  }

  for (const scale of ['board', 'phone']) {
    await page.getByRole('combobox', { name: 'Scale', exact: true }).selectOption(scale);
    for (const theme of ['day', 'night']) {
      await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption(theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const name of ['Button', 'EventFields', 'TopBar']) {
        await picker.selectOption(name);
        await expect(page.locator('.preview')).toHaveAttribute('data-scale', scale);
        await page.evaluate(() => document.fonts.ready);
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect(
          axe.violations.map((violation) => [
            violation.id,
            violation.nodes.map((node) => node.target),
          ]),
          `${name}, ${scale}, ${theme}`,
        ).toEqual([]);
      }
    }
  }

  await page.goto('/#/__patterns');
  await expect(page.getByRole('heading', { name: 'Pair this board' })).toBeVisible();
});

test('Daylight loading wave animates only its five rays and respects both motion settings', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('http://localhost:4311/#/__patterns');
  await page.getByRole('combobox', { name: 'Pattern', exact: true }).selectOption('DaylightLoader');
  const loader = page.locator('.preview').getByRole('status');
  await expect(loader).toContainText('Loading calendar…');
  const paths = loader.locator('svg g > path');
  await expect(paths).toHaveCount(6);
  const timing = () =>
    paths.evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        return [style.animationDuration, style.animationDelay];
      }),
    );
  expect(await timing()).toEqual([
    ['1s', '0s'],
    ['1s', '-0.8s'],
    ['1s', '-0.6s'],
    ['1s', '-0.4s'],
    ['1s', '-0.2s'],
    ['0s', '0s'],
  ]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(paths.first()).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => document.documentElement.classList.add('no-motion'));
  await expect(paths.first()).toHaveCSS('animation-name', 'none');
});
