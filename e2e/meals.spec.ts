// Meals (T-25) at 1440×2560 against the emulators and the seed's demo week of meals.
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });
test.beforeEach(async () => {
  await seedEmulator();
  // Board-added grocery items from earlier runs would hide "missing" ingredients.
  const items = await db.collection('lists/lst_grocery/items').get();
  await Promise.all(items.docs.filter((d) => d.id.startsWith('local_')).map((d) => d.ref.delete()));
});

async function openMeals(page: Page): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('link', { name: 'Meals' }).click();
  await expect(page.getByRole('link', { name: 'Meals' })).toHaveAttribute('aria-current', 'page');
}

const card = (page: Page) => page.locator('.recipe');

test('the week grid by slot, opening on tonight’s recipe @ui', async ({ page }) => {
  await openMeals(page);
  for (const slot of ['Lunch', 'Dinner']) {
    await expect(page.getByRole('heading', { name: slot, level: 2 })).toBeVisible();
  }
  await expect(page.locator('.mw-cell[aria-pressed]')).not.toHaveCount(0);
  await expect(card(page).getByRole('heading', { name: 'Black bean tacos' })).toBeVisible();
  await expect(card(page)).toContainText('Tonight');
  await expect(card(page).getByRole('heading', { name: 'Produce', level: 4 })).toBeVisible();
  await expect(card(page).locator('.steps li')).toHaveCount(3);
  await expectGates(page, 'board');
  await expect(page.locator('.board')).toHaveJSProperty('scrollHeight', 2560);
});

test('tapping a meal shows its recipe; a free-text meal says so', async ({ page }) => {
  await openMeals(page);
  await page.getByRole('button', { name: /Sheet-pan meatball pasta/ }).click();
  await expect(card(page).getByRole('heading', { name: 'Sheet-pan meatball pasta' })).toBeVisible();
  await expect(card(page)).toContainText('30 min');
  await page.getByRole('button', { name: /Pizza night/ }).click();
  await expect(card(page)).toContainText('No recipe for this one.');
});

test('Add to Grocery adds only what isn’t on the list, with its aisle', async ({ page }) => {
  await openMeals(page);
  // Seed Grocery already has tortillas, black beans, avocados, limes and cheese.
  const add = card(page).getByRole('button', { name: 'Add 1 to Grocery' });
  await add.click();
  await expect(card(page)).toContainText('Added 1 to Grocery');
  const local = (await db.collection('lists/lst_grocery/items').get()).docs.filter((d) =>
    d.id.startsWith('local_'),
  );
  expect(local.map((d) => d.data())).toMatchObject([
    { title: 'Cilantro', aisle: 'produce', writeState: 'pending', origin: 'board' },
  ]);
  await page.getByRole('link', { name: 'Lists' }).click();
  await expect(page.getByRole('button', { name: /Cilantro/ })).toBeVisible();
});

test('prev / next / This week move the grid', async ({ page }) => {
  await openMeals(page);
  const title = await page.getByRole('heading', { level: 1 }).textContent();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(title ?? '');
  await page.getByRole('button', { name: 'This week' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title ?? '');
});
