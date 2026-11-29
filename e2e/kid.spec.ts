// Kid mode (T-30) at 1440×2560 against the emulators and the seed (Mia has 42 stars).
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

// A chore due in every part of day, so the tests don't depend on the clock. Same id and doc as
// chores.spec.ts, so neither spec leaves a second "Feed the fish" behind for the other.
const fish = {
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

test.beforeEach(async ({ page }) => {
  await seedEmulator();
  await db.doc('chores/chr_e2e').set(fish);
  await db.recursiveDelete(db.collection('completions'));
  await db.recursiveDelete(db.collection('rewardRedemptions'));
  await page.clock.install();
});

const pin = async (page: Page) => {
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
};

async function enterKidMode(page: Page): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('link', { name: 'Chores' }).click();
  await page.getByRole('button', { name: 'Kid mode for Mia' }).click();
  await pin(page);
  await expect(page).toHaveURL(/\/kid\/mem_mia$/);
  await expect(page.getByRole('heading', { name: 'Mia', level: 1 })).toBeVisible();
}

test('an adult enters with the PIN; no tabs, no lock pill, the board locked again @ui', async ({
  page,
}) => {
  await enterKidMode(page);
  await expect(page.getByRole('navigation', { name: 'Screens' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Lock/ })).toHaveCount(0);
  await expect(page.locator('.km-stars')).toHaveText('42 stars');
  await expect(page.getByRole('button', { name: /Feed the fish/ })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText('10:00');
  await expectGates(page, 'board');
});

test('tapping a chore completes it and adds its stars', async ({ page }) => {
  await enterKidMode(page);
  const row = page.getByRole('button', { name: /Feed the fish/ });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.km-stars')).toHaveText('45 stars');
  await expect
    .poll(async () => (await db.collection('completions').get()).docs.map((d) => d.data()))
    .toEqual([expect.objectContaining({ taskId: 'chr_e2e', memberId: 'mem_mia', by: 'board' })]);
});

// Shared chores (`*`) are on every kid's list, in kid mode too. The seed doesn't remove it.
const walk = { ...fish, choreId: 'chr_e2e_shared', title: 'Walk Biscuit', assignee: '*', stars: 2 };
test.afterEach(async () => {
  await db.doc('chores/chr_e2e_shared').delete();
});
const sharedDocs = async () =>
  (await db.collection('completions').where('taskId', '==', 'chr_e2e_shared').get()).docs;

test('a shared chore shows in kid mode, and a tap claims it for the kid', async ({ page }) => {
  await db.doc('chores/chr_e2e_shared').set(walk);
  await enterKidMode(page);
  const row = page.getByRole('button', { name: /Walk Biscuit/ });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toContainText('Done by Mia');
  await expect
    .poll(async () => (await sharedDocs()).map((d) => d.data().memberId))
    .toEqual(['mem_mia']);
});

test("someone else's shared claim says who; the kid can't undo it", async ({ page }) => {
  await db.doc('chores/chr_e2e_shared').set(walk);
  await enterKidMode(page);
  // Leo claims it elsewhere (the admin SDK skips rules; same id the board writes).
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(
    await page.evaluate(() => Date.now()),
  );
  await db.doc(`completions/${date}_chr_e2e_shared_shared`).set({
    date,
    taskId: 'chr_e2e_shared',
    taskType: 'chore',
    memberId: 'mem_leo',
    completedAt: new Date().toISOString(),
    by: 'board',
    undone: false,
  });
  const row = page.getByRole('button', { name: /Walk Biscuit/ });
  await expect(row).toContainText('Done by Leo');
  await row.click();
  await expect(row).toContainText('Already done by Leo');
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.km-stars')).toHaveText('42 stars');
  expect((await sharedDocs()).length).toBe(1);
});

test('the timer counts down, pauses and resets', async ({ page }) => {
  await enterKidMode(page);
  const minutes = page.getByRole('group', { name: 'Minutes' });
  await minutes.getByRole('button', { name: '5 minutes', exact: true }).click();
  await expect(page.getByRole('timer')).toHaveText('5:00');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.clock.fastForward('01:00');
  await expect(page.getByRole('timer')).toHaveText('4:00');
  await expect(minutes.getByRole('button', { name: '10 minutes', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.fastForward('01:00');
  await expect(page.getByRole('timer')).toHaveText('4:00');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.clock.fastForward('04:01');
  await expect(page.getByRole('timer')).toHaveText('Time’s up!');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByRole('timer')).toHaveText('5:00');
});

test('idle time keeps kid mode; only the PIN leaves it', async ({ page }) => {
  await enterKidMode(page);
  await page.clock.fastForward('03:00'); // past the 2-minute idle return
  await expect(page).toHaveURL(/\/kid\/mem_mia$/);
  await page.getByRole('button', { name: 'Exit kid mode' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await pin(page);
  await expect(page).toHaveURL(/\/chores$/);
  await expect(page.getByRole('button', { name: 'Adult menu' })).toBeVisible(); // locked
});

test('a running timer holds the screensaver off', async ({ page }) => {
  const photo = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>')}`;
  await db.doc('photos/list').set({ photos: [{ id: 'p', url: photo }] });
  await db.doc('settings/board').update({ sleepWindow: { start: '03:00', end: '03:01' } });
  await enterKidMode(page);
  await page.getByRole('button', { name: '20 minutes', exact: true }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  await page.clock.fastForward('12:00');
  await expect(page.locator('.saver')).toHaveCount(0);
  await expect(page.getByRole('timer')).toHaveText('8:00');
  // Paused, the usual idle rule applies again.
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.clock.fastForward('10:05');
  await expect(page.locator('.saver')).toBeVisible();
});
