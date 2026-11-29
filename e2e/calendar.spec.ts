// Calendar (T-22a) at 1440×2560 against the emulators and the seed's demo week.
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });
test.beforeEach(async () => {
  await seedEmulator();
  await db.recursiveDelete(db.collection('proposedEvents'));
});

const monthTitle = () =>
  new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Chicago',
  }).format(new Date());

async function openCalendar(page: Page): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(monthTitle());
}

const viewButton = (page: Page, name: string) =>
  page.getByRole('group', { name: 'View' }).getByRole('button', { name });

test('opens to Month, which passes the gates @ui', async ({ page }) => {
  await openCalendar(page);
  await expect(viewButton(page, 'Month')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.m-cell.today')).toHaveCount(1);
  await expect(page.getByText('Swim').filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator('.m-cell.today')).toContainText('+2 more'); // today has 6 events
  await expectGates(page, 'board');
  await expect(page.locator('.board')).toHaveJSProperty('scrollHeight', 2560);
});

test('prev / next / Today move the month', async ({ page }) => {
  await openCalendar(page);
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(monthTitle());
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(monthTitle());
});

test('a month cell opens Day, split by person @ui', async ({ page }) => {
  await openCalendar(page);
  await page.locator('.m-cell.today').click();
  await expect(viewButton(page, 'Day')).toHaveAttribute('aria-pressed', 'true');
  const grid = page.locator('.grid-card');
  for (const name of ['Alex', 'Jordan', 'Mia', 'Leo']) {
    await expect(grid.locator('.g-head').getByText(name)).toBeVisible();
  }
  await expect(grid.getByText('Swim')).toBeVisible();
  await expectGates(page, 'board');
});

test('Week shows 7 day columns on the time grid @ui', async ({ page }) => {
  await openCalendar(page);
  await viewButton(page, 'Week').click();
  await expect(page.locator('.g-head .num')).toHaveCount(7);
  await expect(page.locator('.g-head .today')).toHaveCount(1);
  await expect(page.locator('.cols .col')).toHaveCount(7);
  await expect(page.locator('.col .ev.split')).toHaveCount(2); // Piano beside Swim, today
  await expectGates(page, 'board');
});

test('Rows shows Mon–Sun cards and countdowns @ui', async ({ page }) => {
  await openCalendar(page);
  await viewButton(page, 'Rows').click();
  const rows = page.locator('.rows');
  await expect(rows.locator('.day-head')).toHaveCount(7);
  await expect(rows.locator('.day-head').first()).toContainText(/Mon|Today/);
  await expect(rows.getByRole('heading', { name: 'Countdowns' })).toBeVisible();
  await expect(rows.getByText("Trip to Grandma's")).toBeVisible();
  await expectGates(page, 'board');
});

test('Schedule lists two weeks; the person filter hides owned events @ui', async ({ page }) => {
  await openCalendar(page);
  await viewButton(page, 'Schedule').click();
  const list = page.locator('.schedule');
  await expect(list.getByText('Soccer game')).toBeVisible(); // Leo's
  await expect(list.getByText('Pizza night')).toBeVisible(); // family
  await expectGates(page, 'board');

  const leo = page.getByRole('group', { name: 'Show people' }).getByRole('button', { name: 'Leo' });
  await leo.click();
  await expect(leo).toHaveAttribute('aria-pressed', 'false');
  await expect(list.getByText('Soccer game')).toHaveCount(0);
  await expect(list.getByText('Pizza night')).toBeVisible();
  await leo.click();
  await expect(list.getByText('Soccer game')).toBeVisible();
});

// --- T-22b: event sheet, add/edit, countdown badges, event weather -------------------

const sheet = (page: Page) => page.getByRole('dialog');

async function enterPin(page: Page): Promise<void> {
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
}

const proposals = async () =>
  (await db.collection('proposedEvents').get()).docs.map((d) => d.data());

test('tapping an event opens its details, with weather; Google events have no Edit @ui', async ({
  page,
}) => {
  await db.doc('events/demo_ev1').update({
    location: 'Y pool',
    weather: { tempHighF: 52, tempLowF: 38, precipPct: 40, code: 61, at: new Date().toISOString() },
  });
  await openCalendar(page);
  await viewButton(page, 'Rows').click();
  await page.locator('.rows').getByRole('button', { name: /Swim/ }).first().click();
  await expect(sheet(page).getByRole('heading', { name: 'Swim' })).toBeVisible();
  await expect(sheet(page)).toContainText('Y pool');
  await expect(sheet(page)).toContainText('52° / 38° · 40% rain');
  await expect(sheet(page).getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expectGates(page, 'board');
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(sheet(page)).toHaveCount(0);

  await viewButton(page, 'Schedule').click(); // weather also rides along on the agenda row
  await expect(page.locator('.s-weather').first()).toContainText('52°');
});

test('notes and reminders show on any event; an adult sets them on a Google event @ui', async ({
  page,
}) => {
  await db.doc('events/demo_ev1').update({ description: 'Bring goggles\nTowel too' });
  await openCalendar(page);
  await viewButton(page, 'Rows').click();
  await page.locator('.rows').getByRole('button', { name: /Swim/ }).first().click();
  await expect(sheet(page).locator('.ev-notes')).toHaveText('Bring goggles\nTowel too');
  await sheet(page).getByRole('button', { name: 'Reminder & notes' }).click();
  await enterPin(page);
  await expect(sheet(page).getByRole('heading', { name: 'Reminder & notes' })).toBeVisible();
  await expect(sheet(page).getByLabel('Title')).toHaveCount(0); // only notes and reminder
  const remind = sheet(page).getByRole('group', { name: 'Remind' });
  await remind.getByRole('button', { name: 'Custom' }).click();
  await sheet(page).getByRole('button', { name: 'Remind earlier' }).click();
  await expect(sheet(page)).toContainText('20 min');
  await expectGates(page, 'board');
  await sheet(page).getByLabel('Notes').fill('Bring goggles');
  await sheet(page).getByRole('button', { name: 'Save' }).click();

  await expect.poll(proposals).toHaveLength(1);
  expect((await proposals())[0]).toMatchObject({
    title: 'Swim',
    description: 'Bring goggles',
    reminderMinutes: 20,
    editOf: 'demo_ev1',
  });
});

test('Rows shows a countdown badge on the counted-down event @ui', async ({ page }) => {
  await db.doc('events/demo_ev1').update({ countdown: true });
  await openCalendar(page);
  await viewButton(page, 'Rows').click();
  await expect(page.locator('.rows .ev .countdown-badge').first()).toHaveText('Today');
});

test('Add event asks for the PIN, then files a proposal that shows at once @ui', async ({
  page,
}) => {
  await openCalendar(page);
  await page.getByRole('button', { name: 'Add event' }).first().click();
  await enterPin(page);
  await expect(sheet(page).getByRole('heading', { name: 'Add event' })).toBeVisible();
  await expectGates(page, 'board');
  const save = sheet(page).getByRole('button', { name: 'Add event' });
  await expect(save).toBeDisabled();
  await sheet(page).getByLabel('Title').fill('Vet visit');
  await sheet(page).getByRole('button', { name: 'Starts 15 minutes later' }).click();
  await sheet(page)
    .getByRole('group', { name: 'Who' })
    .getByRole('button', { name: 'Leo' })
    .click();
  await sheet(page).getByLabel('Place').fill('Oak Vet');
  await sheet(page)
    .getByRole('group', { name: 'Remind' })
    .getByRole('button', { name: '30 min' })
    .click();
  await save.click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('.event-sheet')).toHaveCount(0); // its 160 ms exit has finished

  await expect.poll(proposals).toHaveLength(1);
  const [p] = await proposals();
  expect(p).toMatchObject({
    title: 'Vet visit',
    allDay: false,
    memberIds: ['mem_leo'],
    location: 'Oak Vet',
    reminderMinutes: 30,
    createdBy: 'board-pin',
    writeState: 'pending',
  });
  expect(Date.parse(p?.['end']) - Date.parse(p?.['start'])).toBe(3_600_000);
  // Shows before Functions and sync catch up, marked as waiting.
  await viewButton(page, 'Schedule').click();
  await page
    .locator('.schedule')
    .getByRole('button', { name: /Vet visit/ })
    .click();
  await expect(sheet(page)).toContainText('Waiting to sync');
});

test('a board-added event can be edited; the edit targets it by id', async ({ page }) => {
  await db.doc('events/demo_ev1').update({ source: 'board' });
  await openCalendar(page);
  await viewButton(page, 'Rows').click();
  await page.locator('.rows').getByRole('button', { name: /Swim/ }).first().click();
  await sheet(page).getByRole('button', { name: 'Edit' }).click();
  await enterPin(page);
  await expect(sheet(page).getByRole('heading', { name: 'Edit event' })).toBeVisible();
  await expect(sheet(page).getByLabel('Title')).toHaveValue('Swim');
  await sheet(page).getByLabel('Title').fill('Swim meet');
  await sheet(page).getByRole('button', { name: 'Save' }).click();

  await expect.poll(proposals).toHaveLength(1);
  expect((await proposals())[0]).toMatchObject({ title: 'Swim meet', editOf: 'demo_ev1' });
  await expect(page.locator('.rows').getByRole('button', { name: /Swim meet/ })).toBeVisible();
});

test('tapping an empty hour on Week adds at that hour', async ({ page }) => {
  await openCalendar(page);
  await viewButton(page, 'Week').click();
  await page
    .getByRole('button', { name: /^Add event .* at 2 PM$/ })
    .first()
    .click();
  await enterPin(page);
  await expect(sheet(page)).toContainText('2:00 PM');
  await expect(sheet(page)).toContainText('3:00 PM');
});
