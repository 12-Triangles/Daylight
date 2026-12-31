// Settings behind the PIN (T-29) at 1440×2560 against the emulators.
import { expect, test, type Page } from '@playwright/test';
import { adminAuth, db, expectGates, openPairedBoard, seedEmulator } from './support.ts';

test.use({ viewport: { width: 1440, height: 2560 } });

/** "HH:MM" in Chicago, `offsetMin` from now, rounded down to 15 minutes. */
function homeTime(offsetMin: number): string {
  const hm = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(Date.now() + offsetMin * 60_000);
  const [h, m] = hm.split(':').map(Number) as [number, number];
  return `${String(h).padStart(2, '0')}:${String(m - (m % 15)).padStart(2, '0')}`;
}
const label = (hm: string) => {
  const [h, m] = hm.split(':').map(Number) as [number, number];
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
// A sleep window hours away, so the night dim (T-28a) can't cover the test.
const START = homeTime(240);
const END = homeTime(360);

test.beforeEach(async () => {
  await seedEmulator();
  await db.doc('settings/board').update({ sleepWindow: { start: START, end: END } });
  const old = await db.collection('settingsEdits').get();
  await Promise.all(old.docs.map((d) => d.ref.delete()));
});

async function openSettings(page: Page): Promise<void> {
  await openPairedBoard(page);
  await page.getByRole('button', { name: 'Adult menu' }).click();
  for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
  await expect(page).toHaveURL(/\/adult\/review$/);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
}

const edits = async () =>
  (await db.collection('settingsEdits').get()).docs.map((d) => {
    const { target, key, value, writeState, memberId } = d.data();
    return { target, key, value, writeState, ...(memberId ? { memberId } : {}) };
  });

test('Settings shows people, night, weather and week start @ui', async ({ page }) => {
  await openSettings(page);
  for (const name of ['Alex', 'Jordan', 'Mia', 'Leo']) {
    await expect(page.getByRole('group', { name: `${name}’s color` })).toBeVisible();
  }
  await expect(page.locator('.stepper-value')).toHaveText([
    label(START),
    label(END),
    '10 min idle',
  ]);
  await expect(page.getByRole('textbox', { name: 'Zip code' })).toHaveValue('');
  await expect(page.locator('label[for="weather-place"]')).toContainText('Home');
  await expect(page.getByRole('button', { name: 'Sunday' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectGates(page, 'board');
});

test('changes file pending edits and show at once with Waiting to sync', async ({ page }) => {
  await openSettings(page);

  await page
    .getByRole('group', { name: 'Leo’s color' })
    .getByRole('button', { name: 'mint' })
    .click();
  await expect(
    page.getByRole('group', { name: 'Leo’s color' }).getByRole('button', { name: 'mint' }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Until 15 minutes later' }).click();
  const [eh, em] = END.split(':').map(Number) as [number, number];
  const t = (eh * 60 + em + 15) % 1440;
  const later = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  await expect(page.locator('.stepper-value').nth(1)).toHaveText(label(later));

  const zip = page.getByRole('textbox', { name: 'Zip code' });
  await zip.fill('6802');
  await page.getByRole('button', { name: 'Save zip code' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter a 5-digit zip');
  await zip.fill('68022');
  await page.getByRole('button', { name: 'Save zip code' }).click();

  await page.getByRole('button', { name: 'Monday' }).click();
  await expect(page.getByRole('button', { name: 'Monday' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await expect(page.getByText('Waiting to sync')).toHaveCount(4);
  await expect.poll(edits).toEqual(
    expect.arrayContaining([
      { target: 'member', memberId: 'mem_leo', key: 'color', value: 'mint', writeState: 'pending' },
      {
        target: 'settings',
        key: 'sleep_window',
        value: `${START}-${later}`,
        writeState: 'pending',
      },
      { target: 'settings', key: 'weather_location', value: '68022', writeState: 'pending' },
      { target: 'settings', key: 'week_start', value: 'mon', writeState: 'pending' },
    ]),
  );
  await expectGates(page, 'board');
});

test('a zip Functions can’t find says so and keeps the old place (T-45)', async ({ page }) => {
  await openSettings(page);
  await page.getByRole('textbox', { name: 'Zip code' }).fill('99999');
  await page.getByRole('button', { name: 'Save zip code' }).click();
  await expect.poll(async () => (await db.collection('settingsEdits').get()).size).toBe(1);
  const [filed] = (await db.collection('settingsEdits').get()).docs;
  // What writebackSettingsEdit does on a miss (the emulator has no Google, so it never runs).
  await filed?.ref.update({ writeState: 'error', error: 'zip_not_found' });
  await expect(page.getByRole('alert')).toHaveText('Couldn’t find that zip');
  await expect(page.locator('label[for="weather-place"]')).not.toContainText('Waiting to sync');
  await expect(page.getByRole('textbox', { name: 'Zip code' })).toHaveValue('99999');
});

test('rules: a paired board needs the PIN claim to file settings edits', async () => {
  const auth = 'http://127.0.0.1:9099';
  // A fresh anonymous board, paired by an adult.
  const signUp = await fetch(
    `${auth}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ returnSecureToken: true }),
    },
  ).then((r) => r.json() as Promise<{ localId: string; idToken: string; refreshToken: string }>);
  await db
    .doc(`devices/${signUp.localId}`)
    .set({ label: 'rules test', pairedBy: 'alex@example.com', pairedAt: new Date().toISOString() });

  const write = (token: string, key = 'week_start', value = 'mon') =>
    fetch(
      'http://127.0.0.1:8080/v1/projects/demo-daylight/databases/(default)/documents/settingsEdits',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            target: { stringValue: 'settings' },
            key: { stringValue: key },
            value: { stringValue: value },
            by: { stringValue: 'board-pin' },
            at: { stringValue: new Date().toISOString() },
            writeState: { stringValue: 'pending' },
          },
        }),
      },
    );
  expect((await write(signUp.idToken)).status).toBe(403); // locked

  // What unlockAdult does after a right PIN: the adultUntil claim, then a token refresh.
  await adminAuth.setCustomUserClaims(signUp.localId, { adultUntil: Date.now() + 600_000 });
  const refreshed = await fetch(`${auth}/securetoken.googleapis.com/v1/token?key=demo-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=refresh_token&refresh_token=${signUp.refreshToken}`,
  }).then((r) => r.json() as Promise<{ id_token: string }>);
  expect((await write(refreshed.id_token)).status).toBe(200); // unlocked

  // Even unlocked, values must match the sheet's formats: a hex color is refused.
  const badColor = await fetch(
    'http://127.0.0.1:8080/v1/projects/demo-daylight/databases/(default)/documents/settingsEdits',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${refreshed.id_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          target: { stringValue: 'member' },
          memberId: { stringValue: 'mem_leo' },
          key: { stringValue: 'color' },
          value: { stringValue: '#ff0000' },
          by: { stringValue: 'board-pin' },
          at: { stringValue: new Date().toISOString() },
          writeState: { stringValue: 'pending' },
        },
      }),
    },
  );
  expect(badColor.status).toBe(403);

  const t = refreshed.id_token;
  expect((await write(t, 'screensaver_minutes', '5')).status).toBe(200);
  expect((await write(t, 'screensaver_minutes', '-1')).status).toBe(403);
  // T-46
  expect((await write(t, 'screensaver_enabled', 'FALSE')).status).toBe(200);
  expect((await write(t, 'screensaver_overlay', 'maybe')).status).toBe(403);
  expect((await write(t, 'screensaver_paused_until', '2026-11-18T21:30:00.000Z')).status).toBe(200);
  expect((await write(t, 'screensaver_shuffle', 'TRUE')).status).toBe(200);
  expect((await write(t, 'screensaver_shuffle', 'random')).status).toBe(403);
  expect((await write(t, 'screensaver_paused_until', 'tonight')).status).toBe(403);
});

test('a color someone else has is shown as theirs and can’t be picked', async ({ page }) => {
  await openSettings(page);
  const leo = page.getByRole('group', { name: 'Leo’s color' });
  const sky = leo.getByRole('button', { name: 'sky, Mia’s color' });
  await expect(sky).toHaveAttribute('aria-disabled', 'true');
  await expect(sky).toHaveText('M');
  await sky.click({ force: true }); // a determined tap still does nothing
  await expect(leo.getByRole('button', { name: 'rose' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(edits).toEqual([]);
});

test('the screensaver minutes stepper, switches and Test button', async ({ page }) => {
  await db.doc('photos/list').set({
    photos: [
      {
        id: 'ph_a',
        url: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2230%22 height=%2240%22/%3E',
      },
    ],
  });
  await openSettings(page);
  await page.getByRole('button', { name: 'Start the screensaver a minute later' }).click();
  await expect(page.getByText('11 min idle')).toBeVisible(); // the seed has 10
  // T-46: both switches start on (no Sheet row yet) and save TRUE/FALSE
  const overlay = page.getByRole('switch', { name: /Clock and weather/ });
  await expect(page.getByRole('switch', { name: /^Screensaver/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await overlay.click();
  await expect(overlay).toHaveAttribute('aria-checked', 'false');
  const shuffle = page.getByRole('switch', { name: /Shuffle photos/ });
  await expect(shuffle).toHaveAttribute('aria-checked', 'false');
  await shuffle.click();
  await expect(shuffle).toHaveAttribute('aria-checked', 'true');
  await expect.poll(edits).toEqual(
    expect.arrayContaining([
      { target: 'settings', key: 'screensaver_minutes', value: '11', writeState: 'pending' },
      { target: 'settings', key: 'screensaver_overlay', value: 'FALSE', writeState: 'pending' },
      { target: 'settings', key: 'screensaver_shuffle', value: 'TRUE', writeState: 'pending' },
    ]),
  );

  await page.getByRole('button', { name: 'Test screensaver' }).click();
  await expect(page.locator('.saver .saver-page img')).toBeVisible();
  await page.locator('.saver').click();
  await expect(page.locator('.saver')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
});

test('Reduce motion turns every animation off on this device and survives a reload', async ({
  page,
}) => {
  await openSettings(page);
  const motionOff = page.getByRole('switch', { name: 'Reduce motion' });
  await expect(motionOff).toHaveAttribute('aria-checked', 'false');
  await motionOff.click();
  await expect(motionOff).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveClass(/\bno-motion\b/);
  const durations = await motionOff.evaluate((el) => {
    const s = getComputedStyle(el.querySelector('.switch-thumb') ?? el);
    return [s.transitionDuration, s.animationName];
  });
  expect(durations).toEqual(['0s', 'none']);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/\bno-motion\b/);
  expect(await edits()).toEqual([]); // a device preference, never a Sheet edit
});

test('adults can set up a weekly chore and hide the reward catalog', async ({ page }) => {
  await openSettings(page);
  const setup = page.getByRole('region', { name: 'Household setup' });
  await setup.getByLabel('Title').fill('Refill the pet bowl');
  await setup.getByLabel('Mia', { exact: true }).check();
  await setup.getByLabel('Repeat').selectOption('weekly');
  await setup.getByLabel('Mon', { exact: true }).check();
  await setup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(setup.getByRole('status')).toHaveText('Saved.');
  await expect
    .poll(async () => {
      const result = await db
        .collection('chores')
        .where('title', '==', 'Refill the pet bowl')
        .get();
      return result.docs[0]?.get('recurrence');
    })
    .toBe('FREQ=WEEKLY;BYDAY=MO');
  await setup.getByLabel('Manage').selectOption('Rewards');
  await setup.getByLabel('Show rewards in Chores').uncheck();
  await expect(setup.getByRole('status')).toHaveText('Visibility saved.');
  await expect
    .poll(async () => (await db.doc('settings/board').get()).get('showRewardsInChores'))
    .toBe(false);
});

test('low-stock staples can be added to Grocery once', async ({ page }) => {
  const previous = await db.collection('inventory').where('title', '==', 'Rolled oats').get();
  const previousGroceries = await db
    .collection('lists/lst_grocery/items')
    .where('title', '==', 'Rolled oats')
    .get();
  await Promise.all([...previous.docs, ...previousGroceries.docs].map((item) => item.ref.delete()));
  await openSettings(page);
  const setup = page.getByRole('region', { name: 'Household setup' });
  await setup.getByLabel('Manage').selectOption('Inventory');
  await setup.getByLabel('Title').fill('Rolled oats');
  await setup.getByLabel('Unit').fill('bags');
  await setup.getByLabel('Replacement level').fill('1');
  await setup.getByLabel('Kitchen staple').check();
  await setup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(setup.getByRole('status')).toHaveText('Saved.');
  const item = setup.locator('.record').filter({ hasText: 'Rolled oats' }).last();
  await expect(item).toContainText('Staple out of stock');
  await item.getByRole('button', { name: 'Add to Grocery' }).click();
  await expect(setup.getByRole('status')).toHaveText('Added Rolled oats to Grocery.');
  await item.getByRole('button', { name: 'Add to Grocery' }).click();
  await expect(setup.getByRole('status')).toHaveText('Rolled oats is already on Grocery.');
});

test('household settings callable rejects a signed-out request', async ({ request }) => {
  const response = await request.post(
    'http://127.0.0.1:5001/demo-daylight/us-central1/householdSettings',
    {
      data: { data: { action: 'visibility', visible: false } },
    },
  );
  expect(response.status()).toBe(403);
});
