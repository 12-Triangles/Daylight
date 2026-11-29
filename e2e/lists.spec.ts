// Lists (T-24) at 1440×2560 against the emulators and the seed's lists.
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

test.beforeEach(async () => {
  await seedEmulator();
  // Drop items earlier tests added from the board.
  for (const list of ['lst_grocery', 'lst_jordan']) {
    const added = await db.collection(`lists/${list}/items`).where('origin', '==', 'board').get();
    await Promise.all(
      added.docs.filter((d) => d.id.startsWith('local_')).map((d) => d.ref.delete()),
    );
  }
});

async function openLists(page: Page): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('link', { name: 'Lists' }).click();
  await expect(page.getByRole('heading', { name: 'Grocery', level: 1 })).toBeVisible();
}

const list = (page: Page, name: string) =>
  page.getByRole('group', { name: 'List' }).getByRole('button', { name });

test('Grocery: aisles in store order, two columns, checked collapsed @ui', async ({ page }) => {
  await openLists(page);
  await expect(list(page, 'Grocery')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.aisles .group-label')).toHaveText([
    'Produce',
    'Dairy',
    'Bakery',
    'Pantry',
    'Frozen',
    'Household',
    'Other',
  ]);
  await expect(page.getByText('12 to get · 2 checked')).toBeVisible();
  const toggle = page.getByRole('button', { name: /Checked · 2/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Eggs' })).toHaveCount(0);
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Eggs' })).toHaveAttribute('aria-pressed', 'true');
  await expectGates(page, 'board');
  await expect(page.locator('.board')).toHaveJSProperty('scrollHeight', 2560);
});

test('checking an item sinks it into Checked and writes the toggle', async ({ page }) => {
  await openLists(page);
  await page.getByRole('button', { name: 'Limes' }).click();
  // T-43: it stays among the open rows, checked, for the check to land (240 ms), then moves.
  await expect(page.locator('.aisles .row.done', { hasText: 'Limes' })).toBeVisible();
  await expect(page.locator('.aisles .row', { hasText: 'Limes' })).toHaveCount(0);
  await expect(page.getByText('11 to get · 3 checked')).toBeVisible();
  await expect
    .poll(async () => (await db.doc('lists/lst_grocery/items/itm_limes').get()).data())
    .toMatchObject({ checked: true, writeState: 'pending', origin: 'board' });
});

test('adding an item writes a local item for write-back', async ({ page }) => {
  await openLists(page);
  await page.getByRole('textbox', { name: 'Add to Grocery' }).fill('Maple syrup');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Maple syrup' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Add to Grocery' })).toHaveValue('');
  await expect
    .poll(async () => {
      const q = await db
        .collection('lists/lst_grocery/items')
        .where('title', '==', 'Maple syrup')
        .get();
      return q.docs.map((d) => [d.id.startsWith('local_'), d.get('writeState'), d.get('origin')]);
    })
    .toEqual([[true, 'pending', 'board']]);
});

test('other lists switch in; an empty list says so @ui', async ({ page }) => {
  await openLists(page);
  await list(page, 'Family To-Do').click();
  await expect(page.getByRole('heading', { name: 'Family To-Do', level: 1 })).toBeVisible();
  await expect(page.getByText('4 to do · 0 checked')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Book plumber' })).toBeVisible();
  await expect(page.locator('.aisles .group-label')).toHaveCount(0);
  await expectGates(page, 'board');
  await list(page, 'Jordan').click();
  await expect(
    page.getByText('Jordan is empty. Add something above or from your phone.'),
  ).toBeVisible();
  await expectGates(page, 'board');
});

test('a list with everything checked says All checked, not empty', async ({ page }) => {
  const batch = db.batch();
  for (const id of ['itm_fam_0', 'itm_fam_1', 'itm_fam_2', 'itm_fam_3'])
    batch.update(db.doc(`lists/lst_family/items/${id}`), { checked: true });
  await batch.commit();
  await openLists(page);
  await list(page, 'Family To-Do').click();
  await expect(page.getByText('All checked.')).toBeVisible();
  await expect(page.getByText(/is empty/)).toHaveCount(0);
  // The empty line sits right under the add field, not mid-card.
  const field = await page.getByRole('textbox', { name: 'Add to Family To-Do' }).boundingBox();
  const line = await page.getByText('All checked.').boundingBox();
  if (!field || !line) throw new Error('field or empty line not laid out');
  expect(line.y - (field.y + field.height)).toBeLessThan(120);
});
