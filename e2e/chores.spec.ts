// Chores (T-23) at 1440×2560 against the emulators and the seed's synthetic household.
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

// Chores due in every part of day, so the tests don't depend on the clock.
const fishChore = {
  choreId: 'chr_e2e',
  title: 'Feed the fish',
  assignee: 'mem_mia',
  startDate: '2026-01-01',
  recurrence: 'FREQ=DAILY',
  partOfDay: 'any',
  stars: 3,
  icon: 'fish',
  active: true,
  origin: 'person',
};

test.beforeEach(async () => {
  await seedEmulator();
  await db.doc('chores/chr_e2e').set(fishChore);
  const old = await db.collection('completions').get();
  await Promise.all(old.docs.map((d) => d.ref.delete()));
});

// The shared chore below goes on everyone's list; the seed doesn't remove it, so other specs would see it.
test.afterEach(async () => {
  await db.doc('chores/chr_e2e_shared').delete();
});

async function openChores(page: Page): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('link', { name: 'Chores' }).click();
  await expect(page.getByRole('heading', { name: 'Mia' })).toBeVisible();
}

const kid = (page: Page, name: string) => page.getByRole('region', { name });

test('one column per kid with stars, routine and chores @ui', async ({ page }) => {
  await openChores(page);
  await expect(
    page.getByRole('heading', { level: 2 }).filter({ hasText: /^(Mia|Leo)$/ }),
  ).toHaveCount(2);
  await expect(kid(page, 'Mia').locator('.stars')).toContainText('42');
  await expect(kid(page, 'Leo').locator('.stars')).toContainText('27');
  await expect(kid(page, 'Mia').getByRole('heading', { name: 'Chores' })).toBeVisible();
  await expect(kid(page, 'Mia').getByRole('button', { name: /Feed the fish/ })).toBeVisible();
  await expect(page.getByRole('table', { name: 'This week' }).getByRole('row')).toHaveCount(3);
  await expectGates(page, 'board');
  await expect(page.locator('.board')).toHaveJSProperty('scrollHeight', 2560);
});

test('tapping a chore completes it and ticks the star total up; tapping again undoes', async ({
  page,
}) => {
  await openChores(page);
  const row = kid(page, 'Mia').getByRole('button', { name: /Feed the fish/ });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(kid(page, 'Mia').locator('.stars')).toContainText('45');
  await expect
    .poll(
      async () => (await db.collection('completions').where('taskId', '==', 'chr_e2e').get()).size,
    )
    .toBe(1);
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  await expect(kid(page, 'Mia').locator('.stars')).toContainText('42');
});

test('finishing everything shows All done for today @ui', async ({ page }) => {
  // Only the e2e chore is due for Mia: deactivate her routines and other chores.
  const batch = db.batch();
  for (const id of ['rtn_mia_bed', 'rtn_mia_hw', 'rtn_mia_piano', 'rtn_mia_teeth'])
    batch.update(db.doc(`routines/${id}`), { active: false });
  batch.update(db.doc('chores/chr_mia_dishes'), { active: false });
  await batch.commit();

  await openChores(page);
  const mia = kid(page, 'Mia');
  await expect(mia.getByText('All done for today')).toHaveCount(0);
  await mia.getByRole('button', { name: /Feed the fish/ }).click();
  await expect(mia.getByRole('status')).toHaveText(/All done for today/);
  await expectGates(page, 'board');
});

test('a shared chore done by one person is done in every column; only the doer gets the star', async ({
  page,
}) => {
  // `*` puts it on everyone, so the adults (no chores in the seed) get columns too (T-50).
  await db.doc('chores/chr_e2e_shared').set({
    ...fishChore,
    choreId: 'chr_e2e_shared',
    title: 'Walk Biscuit',
    assignee: '*',
    stars: 2,
    icon: 'dog',
  });
  await openChores(page);
  const names = ['Alex', 'Jordan', 'Mia', 'Leo'];
  const walk = (name: string) => kid(page, name).getByRole('button', { name: /Walk Biscuit/ });
  for (const name of names) await expect(walk(name)).toHaveAttribute('aria-pressed', 'false');
  // Adults earn stars, but Rewards and kid mode stay kid-only.
  await expect(kid(page, 'Alex').getByRole('button', { name: 'Rewards' })).toHaveCount(0);
  await expect(kid(page, 'Alex').getByRole('button', { name: /Kid mode/ })).toHaveCount(0);

  await walk('Mia').click();
  for (const name of names) {
    await expect(walk(name)).toHaveAttribute('aria-pressed', 'true');
    await expect(walk(name)).toContainText('Done by Mia');
  }
  await expect(kid(page, 'Mia').locator('.stars')).toContainText('44');
  await expect(kid(page, 'Leo').locator('.stars')).toContainText('27');
  await expect(kid(page, 'Alex').locator('.stars')).toContainText('0');
  // The week strip counts it done for everyone.
  const week = page.getByRole('table', { name: 'This week' });
  await expect(week.getByRole('row')).toHaveCount(5);

  // A second tap by someone else doesn't take it over or undo it.
  await walk('Leo').click();
  await expect(walk('Leo')).toContainText('Already done by Mia');
  await expect(walk('Leo')).toHaveAttribute('aria-pressed', 'true');
  const docs = async () =>
    (await db.collection('completions').where('taskId', '==', 'chr_e2e_shared').get()).docs;
  await expect.poll(async () => (await docs()).length).toBe(1);
  const [claim] = await docs();
  expect(claim?.id).toMatch(/_chr_e2e_shared_shared$/);
  expect(claim?.data().memberId).toBe('mem_mia');
  await expectGates(page, 'board');

  // Only the doer can undo; then it's open for everyone again.
  await walk('Mia').click();
  for (const name of names) await expect(walk(name)).toHaveAttribute('aria-pressed', 'false');
  await expect(kid(page, 'Mia').locator('.stars')).toContainText('42');
});
