// Review (T-27) at 1440×2560 against the emulators. The seed files four proposals (demoImports):
// a check, a new event from an email, a move of today's Swim, and a list item from a photo.
// The emulator has no Google, so a decision stays "Approving…" (Functions waits, googleReady).
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

test.beforeEach(async () => {
  await db.recursiveDelete(db.collection('importQueue'));
  await seedEmulator();
});

async function openReview(page: Page): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('button', { name: 'Adult menu' }).click();
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
  await expect(page).toHaveURL(/\/adult\/review$/);
}

const card = (page: Page, name: string | RegExp) => page.getByRole('region', { name, exact: true });
const decision = async (id: string) => (await db.doc(`importQueue/${id}`).get()).get('decision');

test('cards newest first, with source, quote, fields and before → after @ui', async ({ page }) => {
  await openReview(page);
  await expect(page.locator('.review .card-title')).toHaveText([
    'Two rides at 4:30 today',
    'Swim meet',
    'Change “Swim”',
    'Add “Glue sticks” to Grocery',
  ]);
  const meet = card(page, 'Swim meet');
  await expect(meet.getByText('Email · 2 h ago')).toBeVisible();
  await expect(meet.getByText(/Westside Swim: this week’s meet/)).toBeVisible();
  await expect(meet.getByText('Westside Pool', { exact: true })).toBeVisible();
  await expect(meet.getByText('Fairly sure', { exact: true })).toBeVisible();
  await expect(meet.locator('.kida-badge')).toHaveText('KIDA');

  // The move: When shows the old time struck, then the new one; Who is unchanged so not listed.
  const move = card(page, 'Change “Swim”');
  await expect(move.locator('del')).toContainText('4:30 PM – 5:30 PM');
  await expect(move.locator('dd')).toContainText('5:00 PM – 6:00 PM');
  await expect(move.locator('dt')).toHaveText(['When']);
  await expect(move.getByText('Sure · changes something a person added')).toBeVisible();

  // Checks have nothing to edit.
  await expect(
    card(page, 'Two rides at 4:30 today').getByRole('button', { name: 'Edit' }),
  ).toHaveCount(0);
  await expectGates(page, 'board');
});

test('Approve and Reject write the decision for Functions', async ({ page }) => {
  await openReview(page);
  const count = page.getByRole('group', { name: 'Adult menu' }).locator('.count');
  await expect(count).toHaveText('4 waiting');
  await card(page, 'Swim meet').getByRole('button', { name: 'Approve' }).click();
  await expect(card(page, 'Swim meet').getByText('Approving…')).toBeVisible();
  await expect(count).toHaveText('3 waiting'); // decided items stop counting
  await expect
    .poll(() => decision('imq_demo_swim'))
    .toMatchObject({
      action: 'approve',
      by: 'board-pin',
    });
  expect(await decision('imq_demo_swim')).not.toHaveProperty('edited');

  const move = card(page, 'Change “Swim”');
  await move.getByRole('button', { name: 'Reject' }).click();
  await expect.poll(() => decision('imq_demo_move')).toMatchObject({ action: 'reject' });
  await expect(move.getByText('Rejecting…')).toBeVisible();

  // A check is a note: one "Got it", no Reject.
  const check = card(page, 'Two rides at 4:30 today');
  await expect(check.getByRole('button', { name: 'Reject' })).toHaveCount(0);
  await check.getByRole('button', { name: 'Got it' }).click();
  await expect.poll(() => decision('imq_demo_check')).toMatchObject({ action: 'approve' });
  await expect(check.getByText('Clearing…')).toBeVisible();
});

test('Edit an event inline, then approve with the edits', async ({ page }) => {
  await openReview(page);
  const meet = card(page, 'Swim meet');
  await meet.getByRole('button', { name: 'Edit' }).click();
  await meet.getByLabel('Title').fill('Swim meet (home)');
  await meet.getByRole('button', { name: 'Starts 15 minutes later' }).click();
  await expectGates(page, 'board');
  await meet.getByRole('button', { name: 'Approve' }).click();
  await expect.poll(() => decision('imq_demo_swim')).toMatchObject({ action: 'approve' });
  const d = await decision('imq_demo_swim');
  expect(d.edited).toMatchObject({
    title: 'Swim meet (home)',
    allDay: false,
    members: ['mem_mia'],
  });
  expect(Date.parse(d.edited.end) - Date.parse(d.edited.start)).toBe(2 * 3_600_000);
  expect(d.edited.location).toBe('Westside Pool');
});

test('Edit a list item, or cancel', async ({ page }) => {
  await openReview(page);
  const glue = card(page, /Glue sticks/);
  await glue.getByRole('button', { name: 'Edit' }).click();
  await glue.getByRole('button', { name: 'Cancel' }).click();
  await expect(glue.getByLabel('Item')).toHaveCount(0);
  await glue.getByRole('button', { name: 'Edit' }).click();
  await glue.getByLabel('Item').fill('Glue sticks (4)');
  await glue.getByRole('button', { name: 'Approve' }).click();
  await expect
    .poll(() => decision('imq_demo_glue'))
    .toMatchObject({
      action: 'approve',
      edited: { title: 'Glue sticks (4)' },
    });
});

test('a failed apply shows why, and deciding again retries', async ({ page }) => {
  await db.doc('importQueue/imq_demo_glue').update({
    decision: { action: 'approve', by: 'board-pin', at: '2026-11-17T10:00:00Z' },
    writeState: 'error',
    applyError: 'No Tasks list "Grocery"',
  });
  await openReview(page);
  const glue = card(page, /Glue sticks/);
  await expect(glue.getByRole('alert')).toContainText('No Tasks list "Grocery"');
  await glue.getByRole('button', { name: 'Approve' }).click();
  await expect(glue.getByText('Approving…')).toBeVisible();
  await expect
    .poll(async () => (await db.doc('importQueue/imq_demo_glue').get()).get('writeState'))
    .toBeUndefined();
});

test('nothing pending says so', async ({ page }) => {
  await db.recursiveDelete(db.collection('importQueue'));
  await openReview(page);
  await expect(page.getByRole('heading', { name: 'Nothing to review' })).toBeVisible();
});
