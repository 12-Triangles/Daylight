// Phone layout (390×844): adult Google sign-in gated by adultEmails/{email}.
import { expect, test, type Page } from '@playwright/test';
import { db, expectGates, seedEmulator, signIn } from './support.ts';

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(() => seedEmulator()); // adultEmails: alex@ and jordan@example.com

test('signed-out phone shows the sign-in screen @ui', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Daylight' })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expectGates(page, 'phone');
});

test('an allow-listed adult gets the phone shell @ui', async ({ page }) => {
  await page.goto('/');
  await signIn(page, 'alex@example.com');
  const tabs = page.getByRole('navigation', { name: 'Screens' });
  await expect(tabs.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
  await expectGates(page, 'phone');
  await tabs.getByRole('link', { name: 'Review' }).click();
  await expect(page.getByRole('heading', { name: 'Review', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adult menu' })).toHaveCount(0); // no PIN on phone
});

test('an account not on the list is turned away @ui', async ({ page }) => {
  await page.goto('/');
  await signIn(page, 'stranger@example.com');
  await expect(page.getByText(/isn’t on your family’s list/)).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expectGates(page, 'phone');
});

// T-31: the phone's own screens, at 390×844, signed in as an adult.
async function openPhone(page: Page): Promise<void> {
  await page.goto('/');
  await signIn(page, 'alex@example.com');
  await expect(page.getByRole('navigation', { name: 'Screens' })).toBeVisible();
}

test('Today shows the date, agenda, chores per kid and Grocery @ui', async ({ page }) => {
  await openPhone(page);
  await expect(page.locator('.p-top-date')).toHaveText(/^\w+day, \w+ \d+$/); // T-51: in the top bar
  await expect(page.getByRole('region', { name: 'Today' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Pair a board' })).toHaveCount(0); // in Settings now
  const chores = page.getByRole('region', { name: 'Chores' });
  await expect(chores.getByText('Mia')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Grocery' }).getByRole('link')).toHaveText(
    /\d+ items?/,
  );
  // Push needs a VAPID key, which the emulators never have: no alerts card here.
  await expect(page.getByRole('region', { name: /Alerts|Add to Home Screen/ })).toHaveCount(0);
  await expectGates(page, 'phone');
});

test('adding to Grocery from Today writes the item', async ({ page }) => {
  // The seed doesn't remove added items; clear this test's own from an earlier run.
  const items = db.collection('lists/lst_grocery/items');
  for (const d of (await items.where('title', '==', 'Phone limes').get()).docs)
    await d.ref.delete();
  await openPhone(page);
  await page.getByRole('textbox', { name: 'Add to Grocery' }).fill('Phone limes');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const grocery = page.getByRole('region', { name: 'Grocery' });
  await expect(grocery.getByRole('button', { name: /Phone limes/ })).toBeVisible();
  await expect
    .poll(
      async () =>
        (await db.collection('lists/lst_grocery/items').where('title', '==', 'Phone limes').get())
          .size,
    )
    .toBe(1);
});

test('Calendar, Lists and Review fit the phone @ui', async ({ page }) => {
  await openPhone(page);
  const tabs = page.getByRole('navigation', { name: 'Screens' });
  await tabs.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('group', { name: 'View' })).toHaveCount(0); // schedule only
  await expect(page.locator('.schedule')).toBeVisible();
  await expectGates(page, 'phone');
  await tabs.getByRole('link', { name: 'Lists' }).click();
  await expect(page.getByRole('textbox', { name: /^Add to / })).toBeVisible();
  await expectGates(page, 'phone');
  await tabs.getByRole('link', { name: /Review/ }).click();
  await expect(page.getByRole('heading', { name: 'Two rides at 4:30 today' })).toBeVisible();
  await expectGates(page, 'phone');
});

test('the Review tab counts pending proposals', async ({ page }) => {
  await openPhone(page); // the seed has KIDA proposals waiting
  await expect(
    page.getByRole('navigation', { name: 'Screens' }).getByRole('link', { name: /Review/ }),
  ).toContainText(/\d+ waiting/);
});

test('the board never registers a service worker (push is phone-only)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 2560 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Pair this board' })).toBeVisible();
  expect(
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
  ).toBe(0);
  const manifest = await page.request.get('/manifest.webmanifest');
  expect((await manifest.json()) as { display: string }).toMatchObject({ display: 'standalone' });
});

/** Nothing wider than the phone: not the page, the scrolling main area, or an open sheet. */
async function expectFits(page: Page): Promise<void> {
  const r = await page.evaluate(() => {
    const main = document.querySelector('.p-main');
    const sheet = document.querySelector('.sheet');
    return {
      main: main ? main.scrollWidth - main.clientWidth : 0,
      sheetRight: sheet ? sheet.getBoundingClientRect().right : 0,
    };
  });
  expect(r.main).toBeLessThanOrEqual(0);
  expect(r.sheetRight).toBeLessThanOrEqual(390);
}

test('event weather, the event sheet and Review edit fit the phone @ui', async ({ page }) => {
  await db.doc('events/demo_ev1').update({
    location: 'Y pool',
    weather: { tempHighF: 52, tempLowF: 38, precipPct: 40, code: 61, at: new Date().toISOString() },
  });
  await openPhone(page);
  const tabs = page.getByRole('navigation', { name: 'Screens' });
  await tabs.getByRole('link', { name: 'Calendar' }).click();
  const swim = page.locator('.schedule').getByRole('button', { name: /Swim/ }).first();
  await expect(swim).toContainText('Mia · Y pool'); // who and where under the title
  await expect(page.locator('.s-weather').first()).toContainText('52°');
  await expectFits(page);
  await page.getByRole('button', { name: 'Add event' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // all six reminder choices show, none hidden in a sideways scroll
  const custom = page
    .getByRole('group', { name: 'Remind' })
    .getByRole('button', { name: 'Custom' });
  await custom.click();
  const box = await custom.boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  await expectFits(page);
  await expectGates(page, 'phone');
  await page.keyboard.press('Escape');
  await tabs.getByRole('link', { name: /Review/ }).click();
  await page.getByRole('button', { name: 'Edit' }).first().click();
  await expect(page.locator('.rv-edit')).toBeVisible();
  await expectFits(page);
});

test('the phone is night themed in the sleep window too @ui', async ({ page }) => {
  const hm = (min: number) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(Date.now() + min * 60_000);
  await db.doc('settings/board').update({ sleepWindow: { start: hm(-60), end: hm(60) } });
  await openPhone(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(page.locator('.night-dim')).toHaveCount(0); // the dim is the board's alone
  await expect(page.getByRole('region', { name: 'Today' })).toBeVisible();
  await expectGates(page, 'phone');
});

test('an adult pairs a new board from the phone with its code @ui', async ({ page, browser }) => {
  test.setTimeout(75_000);
  const progress = db.doc('householdSetup/progress');
  await progress.delete();
  await db.recursiveDelete(db.collection('devices'));
  const board = await browser.newContext({ viewport: { width: 1440, height: 2560 } });
  const panel = await board.newPage();
  await panel.goto('/');
  await expect(panel.getByRole('heading', { name: 'Pair this board' })).toBeVisible();
  const code = ((await panel.locator('.pair-code').textContent()) ?? '').trim().slice(-6);

  await openPhone(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  const card = page.getByRole('region', { name: 'Pair a board' });
  await card.getByRole('textbox', { name: 'Board code' }).fill('zzzzzz');
  await card.getByRole('button', { name: 'Pair' }).click();
  await expect(card.getByRole('status')).toContainText('No board shows that code');
  await card.getByRole('textbox', { name: 'Board code' }).fill(code.toLowerCase());
  await card.getByRole('button', { name: 'Pair' }).click();
  await expect(card.getByRole('status')).toContainText('Paired');
  const setup = page.getByRole('region', { name: 'Set up your household' });
  await expect(setup.getByText('Step 1 of 6 · People')).toBeVisible();
  await setup.getByRole('button', { name: 'Continue' }).click();
  await expect(setup.getByText('Step 2 of 6 · Calendar')).toBeVisible();
  await setup.getByRole('button', { name: 'Load Google calendars' }).click();
  await setup.getByLabel('Choose a calendar').selectOption('demo');
  await setup.getByRole('button', { name: 'Save calendar' }).click();
  await expect(setup.getByText(/Next on the family calendar/)).toBeVisible();
  await setup.getByRole('button', { name: 'Finish later' }).click();
  const secondBoard = await browser.newContext({ viewport: { width: 1440, height: 2560 } });
  const secondPanel = await secondBoard.newPage();
  await secondPanel.goto('/');
  await expect(secondPanel.getByRole('heading', { name: 'Pair this board' })).toBeVisible();
  const secondCode = ((await secondPanel.locator('.pair-code').textContent()) ?? '')
    .trim()
    .slice(-6);
  await card.getByRole('textbox', { name: 'Board code' }).fill(secondCode);
  await card.getByRole('button', { name: 'Pair' }).click();
  await expect(card.getByRole('status')).toContainText('Paired');
  await expect(setup).toHaveCount(0);
  await secondBoard.close();
  await page.reload();
  await page.getByRole('button', { name: 'Resume household setup' }).click();
  await expect(setup.getByText('Step 2 of 6 · Calendar')).toBeVisible();
  for (let i = 3; i <= 6; i++) {
    await setup.getByRole('button', { name: 'Continue' }).click();
    await expect(setup.getByText(new RegExp(`Step ${i} of 6`))).toBeVisible();
  }
  await setup.getByLabel('Foods to avoid').fill('Mushrooms');
  await setup.getByRole('button', { name: 'Save meal preferences' }).click();
  await expect(setup.getByText('Meal preferences saved.')).toBeVisible();
  await setup.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Review household setup' })).toBeVisible();
  expect((await progress.get()).data()).toMatchObject({
    finished: true,
    meals: { avoid: 'Mushrooms' },
  });
  await progress.delete();
  await expectGates(page, 'phone');

  // The board was watching its devices doc: it opens on its own.
  await expect(panel.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  const paired = (await db.collection('devices').get()).docs.filter((d) =>
    d.id.toUpperCase().startsWith(code),
  );
  expect(paired.map((d) => d.get('pairedBy'))).toEqual(['alex@example.com']);
  await board.close();
});

// T-51: the top bar's gear opens Settings with no PIN; Settings reflows to 390px.
test('the top bar gear opens Settings, which fits the phone @ui', async ({ page }) => {
  await openPhone(page);
  const gear = page.getByRole('banner').getByRole('link', { name: 'Settings' });
  await gear.click();
  await expect(page).toHaveURL(/\/adult\/settings$/);
  await expect(gear).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0); // no PIN sheet
  await expect(page.getByRole('heading', { name: 'Paired boards' })).toHaveCount(0); // board-only
  await expect(page.getByRole('button', { name: 'Test screensaver' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Pair a board' })).toBeVisible();
  await expectFits(page);
  await expectGates(page, 'phone');

  // An edit from the phone files a pending settings edit like the board's.
  await page.getByRole('button', { name: 'Until 15 minutes later' }).click();
  await expect
    .poll(
      async () =>
        (await db.collection('settingsEdits').where('by', '==', 'alex@example.com').get()).size,
    )
    .toBeGreaterThan(0);

  // Reload lands back on Settings, still without a PIN.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
});

test('signed out, the Settings route shows sign-in', async ({ page }) => {
  await page.goto('/adult/settings');
  await expect(page.getByRole('heading', { name: 'Daylight' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Settings' })).toHaveCount(0);
});
