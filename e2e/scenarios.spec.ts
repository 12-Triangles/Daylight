// T-40: four end-to-end scenarios on the emulators. Firestore starts empty and everything the
// board shows comes from a fake Google account through the real sync jobs; device writes go
// back through the real write-back and apply code (see fake-google.ts for what's simulated).
import { expect, test, type Browser, type Page } from '@playwright/test';
import { syncCalendarsOnce } from '../functions/src/sync/calendars.ts';
import { syncSheetsOnce } from '../functions/src/sync/sheets.ts';
import { syncTasksOnce } from '../functions/src/sync/tasks.ts';
import { applyDecision } from '../functions/src/writeback/apply.ts';
import {
  writeCompletion,
  writeListItem,
  writeRedemption,
} from '../functions/src/writeback/index.ts';
import { day, FAMILY_CAL, familyGoogle, GROCERY, SHEET, type FakeGoogle } from './fake-google.ts';
import { db, openPairedBoard, seedEmulator, signIn } from './support.ts';

let g: FakeGoogle;

/** The three scheduled syncs, once each (production runs them every 2–5 minutes). */
async function syncAll(): Promise<void> {
  await syncSheetsOnce(g.sheets, db, SHEET);
  await syncCalendarsOnce(g.calendar, db);
  await syncTasksOnce(g.tasks, db);
}

test.beforeEach(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  g = familyGoogle();
  await syncAll();
});

// Leave the seed behind, not this file's family: other specs build on the seed.
test.afterAll(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await seedEmulator();
});

async function openBoard(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 2560 });
  await openPairedBoard(page);
}

/** An adult's phone, in its own browser context (its own sign-in). */
async function openPhone(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await ctx.newPage();
  await phone.goto('/');
  await signIn(phone, 'alex@example.com');
  await expect(phone.getByRole('navigation', { name: 'Screens' })).toBeVisible();
  return phone;
}

const pin = async (page: Page) => {
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
};

test('a school email becomes an event on the board, badged for adults only', async ({
  page,
  browser,
}) => {
  await openBoard(page);
  // KIDA (in Muse) reads the email and, sure enough (≥ 0.85), writes the event to Google.
  const id = await g.kidaEvent(
    'gmail:msg-science',
    'thr-science',
    'Science fair',
    `${day(1)}T18:00:00`,
    `${day(1)}T19:30:00`,
    ['mem_mia'],
  );
  expect((await syncCalendarsOnce(g.calendar, db)).written).toBe(1);

  const doc = await db.doc(`events/${FAMILY_CAL}_${id}`).get();
  expect(doc.get('kidaId')).toMatch(/^[0-9a-f]{64}$/);
  expect(doc.get('memberIds')).toEqual(['mem_mia']);
  await expect(page.locator('.week').getByText('Science fair')).toBeVisible();
  await expect(page.getByText('KIDA')).toHaveCount(0); // the shared board never shows KIDA
  // A second sync of the same calendar changes nothing (no duplicate chip).
  expect((await syncCalendarsOnce(g.calendar, db)).written).toBe(0);
  await expect(page.locator('.week').getByText('Science fair')).toHaveCount(1);

  const phone = await openPhone(browser);
  await phone.getByRole('link', { name: 'Calendar' }).click();
  const chip = phone.locator('.schedule').getByRole('button', { name: /Science fair/ });
  await expect(chip).toContainText('Mia');
  await expect(chip).toContainText('KIDA'); // adults see who made it
  await phone.context().close();
});

test('a kid finishes a chore: Completions and Ledger rows, then the reward is redeemable', async ({
  page,
}) => {
  await openBoard(page);
  await page.getByRole('link', { name: 'Chores' }).click();
  const mia = page.getByRole('region', { name: 'Mia' });
  await expect(mia.locator('.stars')).toContainText('8');
  await mia.getByRole('button', { name: 'Rewards' }).click();
  await expect(mia.getByText('2 more stars')).toBeVisible(); // dessert costs 10
  await mia.getByRole('button', { name: 'Rewards' }).click();

  await mia.getByRole('button', { name: /Feed the fish/ }).click();
  // The completions trigger's work: one Completions row and a +3 Ledger row.
  await expect.poll(async () => (await db.collection('completions').get()).size).toBe(1);
  const [c] = (await db.collection('completions').get()).docs;
  if (!c) throw new Error('no completion');
  await writeCompletion(g.sheets, db, SHEET, c.id, c.data());
  await writeCompletion(g.sheets, db, SHEET, c.id, c.data()); // a retried trigger: no second row
  expect(g.table('Completions').map((r) => r['task_id'])).toEqual(['chr_fish']);
  expect(g.table('Ledger').map((r) => [r['member_id'], r['delta'], r['reason']])).toEqual([
    ['mem_mia', '8', 'adjust'],
    ['mem_mia', '3', 'chore'],
  ]);

  await syncSheetsOnce(g.sheets, db, SHEET);
  expect((await db.doc('starBalances/mem_mia').get()).get('balance')).toBe(11);
  await page.reload(); // no optimistic stars left: the count comes from the Ledger
  await expect(mia.locator('.stars')).toContainText('11');
  await mia.getByRole('button', { name: 'Rewards' }).click();
  await mia.getByRole('button', { name: 'Redeem Pick dessert for 10 stars' }).click();
  await pin(page);
  await expect(mia.locator('.summary')).toHaveText('Redeemed Pick dessert');

  await expect.poll(async () => (await db.collection('rewardRedemptions').get()).size).toBe(1);
  const [r] = (await db.collection('rewardRedemptions').get()).docs;
  if (!r) throw new Error('no redemption');
  await writeRedemption(g.sheets, SHEET, r.id, r.data());
  expect(g.table('Ledger').at(-1)).toMatchObject({
    member_id: 'mem_mia',
    delta: '-10',
    reason: 'redeem',
  });
  await syncSheetsOnce(g.sheets, db, SHEET);
  expect((await db.doc('starBalances/mem_mia').get()).get('balance')).toBe(1);
});

test('a grocery item added on a phone reaches Google Tasks and the board', async ({
  page,
  browser,
}) => {
  await openBoard(page);
  const phone = await openPhone(browser);
  await phone.getByRole('textbox', { name: 'Add to Grocery' }).fill('Oat milk');
  await phone.getByRole('button', { name: 'Add', exact: true }).click();
  // The board sees the phone's pending item through Firestore at once.
  await expect(page.locator('.pair').getByText('Oat milk')).toBeVisible();

  const items = db.collection(`lists/${GROCERY}/items`);
  await expect.poll(async () => (await items.where('title', '==', 'Oat milk').get()).size).toBe(1);
  const [local] = (await items.where('title', '==', 'Oat milk').get()).docs;
  expect(local?.id).toMatch(/^local_/);
  expect(local?.get('origin')).toBe('phone');
  expect(await writeListItem(g.tasks, db, GROCERY, local?.id ?? '')).toBe('inserted');
  const task = g.tasksByList[GROCERY]?.find((t) => t.title === 'Oat milk');
  expect(task).toMatchObject({ status: 'needsAction' });

  // The doc moved to the Google id, and the next Tasks sync keeps exactly one.
  await syncTasksOnce(g.tasks, db);
  const after = (await items.where('title', '==', 'Oat milk').get()).docs;
  expect(after.map((d) => [d.id, d.get('writeState')])).toEqual([[task?.id, 'done']]);
  await page.getByRole('link', { name: 'Lists' }).click();
  await expect(page.getByRole('button', { name: /Oat milk/ })).toHaveCount(1);
  await phone.context().close();
});

test('KIDA wanting to change a person’s event files a proposal; only an approval changes it', async ({
  page,
  browser,
}) => {
  const id = g.personEvent('Dentist', `${day(1)}T15:00:00`, `${day(1)}T16:00:00`, ['mem_leo']);
  await syncCalendarsOnce(g.calendar, db);
  const before = structuredClone(g.event(FAMILY_CAL, id));
  // KIDA reads "moved to 4:00" but the event is a person's (no kidaId): rule 3, propose it.
  g.kidaProposeChange(
    'imq_dentist',
    id,
    { start: `${day(1)}T16:00:00-06:00`, end: `${day(1)}T17:00:00-06:00` },
    'Your appointment has moved to 4:00 PM.',
  );
  await syncSheetsOnce(g.sheets, db, SHEET);
  await syncCalendarsOnce(g.calendar, db);
  expect(g.event(FAMILY_CAL, id)).toEqual(before); // nothing changed in Google

  await openBoard(page);
  const phone = await openPhone(browser);
  await phone.getByRole('link', { name: /Review/ }).click();
  const card = phone.getByRole('region', { name: 'Change “Dentist”' });
  await expect(card).toContainText('Your appointment has moved to 4:00 PM.');
  await card.getByRole('button', { name: 'Approve' }).click();
  await expect
    .poll(async () => (await db.doc('importQueue/imq_dentist').get()).get('decision.action'))
    .toBe('approve');

  // The importQueue trigger's work: patch the event, mark the row, log the adult's decision.
  await applyDecision(
    { calendar: g.calendar, tasks: g.tasks, sheets: g.sheets },
    db,
    SHEET,
    'imq_dentist',
    'e2e',
  );
  expect(g.event(FAMILY_CAL, id)?.start?.dateTime).toBe(`${day(1)}T16:00:00-06:00`);
  expect(g.event(FAMILY_CAL, id)?.extendedProperties?.private?.['kidaId']).toBeUndefined(); // still the person's
  expect(g.table('ImportQueue')[0]).toMatchObject({
    status: 'approved',
    decided_by: 'alex@example.com',
  }); // a phone signs as its adult
  expect(g.table('KIDA_Log').at(-1)).toMatchObject({
    actor: 'adult',
    action: 'approve_event_change',
  });

  await syncAll();
  await expect(card).toHaveCount(0); // the sheet now says approved, so Review drops it
  await expect(page.locator('.week').getByText('Dentist')).toBeVisible();
  await expect(page.locator('.week .ev', { hasText: 'Dentist' })).toContainText('4:00');
  await phone.context().close();
});
