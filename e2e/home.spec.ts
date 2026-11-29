// Home (T-21) at 1440×2560 against the emulators and the seed's synthetic household.
import { expect, test } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

test.beforeEach(async () => {
  await seedEmulator();
  // A chore due in every part of day, so the test doesn't depend on the clock.
  await db.doc('chores/chr_e2e').set({
    choreId: 'chr_e2e',
    title: 'Feed the fish',
    assignee: 'mem_leo',
    startDate: '2026-01-01',
    recurrence: 'FREQ=DAILY',
    partOfDay: 'any',
    stars: 1,
    active: true,
    origin: 'person',
  });
  const old = await db.collection('completions').where('taskId', '==', 'chr_e2e').get();
  await Promise.all(old.docs.map((d) => d.ref.delete()));
});

test('Home shows the rolling week, Chores and Grocery @ui', async ({ page }) => {
  await openPairedBoard(page);
  const week = page.getByRole('region', { name: 'This week' });
  await expect(week.getByRole('heading')).toHaveCount(7);
  await expect(week.getByRole('heading').first()).toContainText('Today');
  await expect(week.getByText('Soccer game')).toBeVisible(); // seeded for tomorrow
  await expect(week.getByText('All day')).toBeVisible();

  const chores = page.getByRole('region', { name: 'Chores' });
  await expect(chores.getByRole('button', { name: /Feed the fish/ })).toBeVisible();
  await expect(chores.locator('.card-meta')).toContainText(/Leo \d+ left/);

  const grocery = page.getByRole('region', { name: 'Grocery' });
  await expect(grocery.getByRole('heading', { name: 'Produce' })).toBeVisible();
  await expect(grocery.getByText('12 items')).toBeVisible();
  await expect(page.locator('.board')).toHaveJSProperty('scrollHeight', 2560); // page never scrolls
  await expectGates(page, 'board');
});

test('tapping a chore writes a completion, tapping again undoes it', async ({ page }) => {
  await openPairedBoard(page);
  const row = page
    .getByRole('region', { name: 'Chores' })
    .getByRole('button', { name: /Feed the fish/ });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(
      async () => (await db.collection('completions').where('taskId', '==', 'chr_e2e').get()).size,
    )
    .toBe(1);

  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await expect
    .poll(async () => {
      const docs = (await db.collection('completions').where('taskId', '==', 'chr_e2e').get()).docs;
      return docs.map((d) => d.get('undone') as boolean).sort();
    })
    .toEqual([false, true]);
  await expect(row).not.toContainText('Not saved yet');
});

test('tapping a grocery item checks it off for write-back', async ({ page }) => {
  await openPairedBoard(page);
  const grocery = page.getByRole('region', { name: 'Grocery' });
  const row = grocery.getByRole('button', { name: 'Avocados' });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(grocery.getByText('11 items')).toBeVisible();
  await expect
    .poll(async () => (await db.doc('lists/lst_grocery/items/itm_avocados').get()).data())
    .toMatchObject({ checked: true, writeState: 'pending', origin: 'board' });
  await expectGates(page, 'board');
});
