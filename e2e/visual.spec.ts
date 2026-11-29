// Pixel-diff baselines for the 4a screens, captured at Checkpoint 2 (PLAN.md Stage 4b).
// The page clock and the seed share one fixed instant, so dates, the clock and "today" never drift.
// Refresh on purpose only: npx playwright test e2e/visual.spec.ts --update-snapshots
import { expect, test, type Page } from '@playwright/test';
import { Timestamp } from 'firebase-admin/firestore';
import { db, openPairedBoard, seedEmulator, signIn } from './support.ts';

// Adult mode expires against the server's real clock, so these run on real time.
const REAL_CLOCK = ['settings', 'top bar, worst case', 'review', 'screensaver'];
const NOW = new Date('2026-11-18T15:00:00Z'); // Wed 9:00 AM CT, mid-week so Rows spans both sides

test.beforeEach(async ({ page }, info) => {
  // Other specs leave docs behind (extra chores, completions, proposals): start from the seed only.
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await seedEmulator(NOW);
  // The adult unlock expires against the server's real clock, so Settings runs on real time.
  if (!REAL_CLOCK.includes(info.title)) await page.clock.setFixedTime(NOW); // Date only; timers still run
});

// Real-clock shots: the hidden clock still takes its width, which changes with the hour
// ("9:05" vs "12:58"), so pin it to the widest time's width (12:58 measures 96px, plus the
// T-47 pill's 8px a side) and the top bar never shifts.
const STEADY_CLOCK = '.clock { visibility: hidden !important; width: 112px; } ';

// Hides real-time and per-run bits (clock, pairing code). Playwright's mask needs the Popover API,
// which Chrome 111 lacks, and its style option didn't take effect here.
async function shot(page: Page, name: string): Promise<void> {
  await page.addStyleTag({
    content: '.clock, .app-settings .row-sub { visibility: hidden !important; }',
  });
  if (name.endsWith('settings')) {
    await expect(
      page.getByRole('region', { name: 'Household setup' }).getByText('Feed Biscuit'),
    ).toBeVisible();
    await page.addStyleTag({
      content: '.household input[type=date] { visibility: hidden !important; }',
    });
  }
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true, animations: 'disabled' });
}

test.describe('board', () => {
  test.use({ viewport: { width: 1440, height: 2560 } });

  test('home', async ({ page }) => {
    await openPairedBoard(page);
    await expect(page.getByText('Swim').filter({ visible: true }).first()).toBeVisible();
    await shot(page, 'home');
  });

  // T-31b: NOW is 9:00 CT, so an 8–10 sleep window makes it night; a tap wakes the board.
  for (const screen of ['Home', 'Calendar', 'Chores']) {
    test(`${screen.toLowerCase()}, night`, async ({ page }) => {
      await openPairedBoard(page);
      await db.doc('settings/board').update({ sleepWindow: { start: '08:00', end: '10:00' } });
      await page.locator('.night-dim').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
      await page.getByRole('link', { name: screen, exact: true }).click();
      await expect(
        page
          .getByText(screen === 'Chores' ? 'Mia' : 'Swim')
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
      await shot(page, `${screen.toLowerCase()}, night`);
    });
  }

  for (const view of ['Month', 'Week', 'Rows', 'Schedule']) {
    test(`calendar ${view}`, async ({ page }) => {
      await openPairedBoard(page);
      await page.getByRole('link', { name: 'Calendar' }).click();
      await page.getByRole('group', { name: 'View' }).getByRole('button', { name: view }).click();
      await expect(page.getByText('Swim').filter({ visible: true }).first()).toBeVisible();
      await shot(page, `calendar-${view.toLowerCase()}`);
    });
  }

  test('event sheet', async ({ page }) => {
    await db.doc('events/demo_ev1').update({
      location: 'Y pool',
      countdown: true,
      source: 'board', // board-made: shows Edit beside Done
      weather: { tempHighF: 52, tempLowF: 38, precipPct: 40, code: 61, at: NOW.toISOString() },
    });
    await openPairedBoard(page);
    await page.getByRole('link', { name: 'Calendar' }).click();
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Rows' }).click();
    await page.locator('.rows').getByRole('button', { name: /Swim/ }).first().click();
    await expect(page.getByRole('dialog')).toContainText('Y pool');
    await shot(page, 'event-sheet');
  });

  test('calendar Schedule with weather and a pending add', async ({ page }) => {
    await db.doc('events/demo_ev1').update({
      weather: { tempHighF: 52, tempLowF: 38, precipPct: 40, code: 61, at: NOW.toISOString() },
    });
    await db.doc('proposedEvents/visual').set({
      title: 'Vet visit',
      start: '2026-11-19T20:00:00Z',
      end: '2026-11-19T21:00:00Z',
      allDay: false,
      memberIds: ['mem_leo'],
      createdBy: 'board-pin',
      writeState: 'pending',
    });
    await openPairedBoard(page);
    await page.getByRole('link', { name: 'Calendar' }).click();
    await page
      .getByRole('group', { name: 'View' })
      .getByRole('button', { name: 'Schedule' })
      .click();
    await expect(page.locator('.ev.pending')).toBeVisible();
    await expect(page.locator('.s-weather')).toBeVisible();
    await shot(page, 'calendar-schedule-weather');
  });

  test('chores', async ({ page }) => {
    await openPairedBoard(page);
    await page.getByRole('link', { name: 'Chores' }).click();
    await expect(page.getByRole('region', { name: 'Mia' }).locator('.stars')).toContainText('42');
    await shot(page, 'chores');
  });

  test('chores, rewards', async ({ page }) => {
    await openPairedBoard(page);
    await page.getByRole('link', { name: 'Chores' }).click();
    for (const name of ['Mia', 'Leo'])
      await page.getByRole('region', { name }).getByRole('button', { name: 'Rewards' }).click();
    await expect(page.getByText('Sleepover with a friend')).toBeVisible();
    await shot(page, 'chores, rewards');
  });

  test('kid mode', async ({ page }) => {
    await openPairedBoard(page);
    // Straight to the route (the PIN way in is covered in kid.spec.ts).
    await page.evaluate(() => {
      history.pushState({}, '', '/kid/mem_mia');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.locator('.km-stars')).toContainText('42');
    await expect(page.locator('.kid-mode .row').first()).toBeVisible();
    await shot(page, 'kid mode');
  });

  test('lists', async ({ page }) => {
    await openPairedBoard(page);
    await page.getByRole('link', { name: 'Lists' }).click();
    await expect(page.locator('.aisles .group-label').first()).toBeVisible();
    await shot(page, 'lists');
  });

  test('meals', async ({ page }) => {
    await openPairedBoard(page);
    await page.getByRole('link', { name: 'Meals' }).click();
    await expect(page.locator('.recipe .steps li')).toHaveCount(3);
    await shot(page, 'meals');
  });

  test('timer sheet', async ({ page }) => {
    await openPairedBoard(page);
    await page.getByRole('button', { name: /\. Timers$/ }).click();
    const sheet = page.getByRole('dialog', { name: 'New timer' });
    await sheet.getByRole('button', { name: '10 min', exact: true }).click();
    await sheet.getByRole('textbox', { name: 'Label' }).fill('Pasta');
    await sheet.getByRole('button', { name: 'Start' }).blur(); // no focus ring in the shot
    await shot(page, 'timer-sheet');
  });

  test('timer strip', async ({ page }) => {
    // Running, paused and ringing (T-47), straight into storage; the page clock is frozen at NOW.
    const t = NOW.getTime();
    const timers = [
      { id: 'a', label: 'Pasta', totalMs: 600_000, endsAt: t + 252_000, leftMs: 600_000 },
      { id: 'b', label: 'Eggs', totalMs: 180_000, endsAt: null, leftMs: 95_000 },
      { id: 'c', label: 'Tea', totalMs: 120_000, endsAt: t - 1_000, leftMs: 120_000 },
    ];
    await page.addInitScript((v) => localStorage.setItem('ml:timers', v), JSON.stringify(timers));
    await openPairedBoard(page);
    await expect(page.getByText('Swim').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tea is done. Tap to stop' })).toBeVisible();
    await shot(page, 'timer-strip');
    // The tallest grid under the strip: it shrinks to fit rather than clipping.
    await page.getByRole('link', { name: 'Calendar' }).click();
    await page.getByRole('button', { name: 'Week', exact: true }).click();
    await shot(page, 'timer-strip-week');
  });

  test('cooking', async ({ page }) => {
    // T-48: one running timer above the view, the place marked on step 2.
    const t = NOW.getTime();
    const timers = [
      { id: 'a', label: 'Rice', totalMs: 900_000, endsAt: t + 512_000, leftMs: 900_000 },
    ];
    await page.addInitScript((v) => localStorage.setItem('ml:timers', v), JSON.stringify(timers));
    await openPairedBoard(page);
    await page.getByRole('link', { name: 'Meals' }).click();
    await page.getByRole('button', { name: 'Expand' }).click();
    await page.locator('.cook-step').nth(1).click();
    await page.locator('.cook-step').nth(1).blur(); // no focus ring in the shot
    await shot(page, 'cooking');
  });

  test('top bar, worst case', async ({ page }) => {
    // Five tabs + sync-lag badge + Lock pill (DESIGN.md Board top bar); the clock stays hidden.
    await db.doc('syncStatus/sheets').set({
      lastSuccessAt: Timestamp.fromMillis(Date.now() - 18 * 60_000 - 5_000),
      state: 'lagging',
    });
    await openPairedBoard(page);
    await expect(page.locator('.lag')).toContainText('18 min');
    // Widest clock and date (T-53): "12:58" and the widest "Wed, Nov 18" over seven years, so
    // every weekday/month pair is tried. Locked, the lag badge and the date fit together.
    await page.evaluate(() => {
      const time = document.querySelector('.clock-time');
      const date = document.querySelector<HTMLElement>('.clock-date');
      if (!time || !date) throw new Error('no clock');
      time.textContent = '12:58';
      const fmt = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
      let widest = '';
      let max = 0;
      for (let d = Date.UTC(2026, 0, 1); d < Date.UTC(2033, 0, 1); d += 86_400_000) {
        date.textContent = fmt.format(d);
        if (date.offsetWidth > max) [max, widest] = [date.offsetWidth, date.textContent];
      }
      date.textContent = widest;
    });
    // Inside the 28px gutter: the pixel baseline alone once accepted an overflow.
    const menu = await page.getByRole('button', { name: 'Adult menu' }).boundingBox();
    expect((menu?.x ?? 0) + (menu?.width ?? 0)).toBeLessThanOrEqual(1412);
    await page.getByRole('button', { name: 'Adult menu' }).click();
    for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Adult mode on. Lock' })).toBeVisible();
    // With the Lock pill too there is no room: the date steps aside (T-53).
    await expect(page.locator('.clock-date')).toHaveCount(0);
    const lock = await page.getByRole('button', { name: 'Adult mode on. Lock' }).boundingBox();
    expect((lock?.x ?? 0) + (lock?.width ?? 0)).toBeLessThanOrEqual(1412);
    // Real clock: the weather icon and seeded temperature follow the hour, so hide them too.
    await page.addStyleTag({
      content: STEADY_CLOCK + '.weather { visibility: hidden !important; }',
    });
    await expect(page.locator('.topbar')).toHaveScreenshot('topbar-worst.png', {
      animations: 'disabled',
    });
  });

  test('review', async ({ page }) => {
    await openPairedBoard(page);
    await page.getByRole('button', { name: 'Adult menu' }).click();
    for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
    await expect(
      page.getByRole('region', { name: 'Change “Swim”', exact: true }).locator('del'),
    ).toBeVisible();
    // Real clock: the weather and the cards' relative ages follow it.
    await page.addStyleTag({
      content: STEADY_CLOCK + '.weather, .rv-source { visibility: hidden !important; }',
    });
    await shot(page, 'review');
  });

  test('screensaver', async ({ page }) => {
    // Runs its own clock from NOW (a frozen one never goes idle); two inline SVG landscape
    // "photos", which share one album page.
    const photo = (fill: string) =>
      `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="${fill}"/><circle cx="800" cy="600" r="300" fill="#fff"/></svg>`,
      )}`;
    await db.doc('photos/list').set({
      photos: [
        { id: 'a', url: photo('#7ccff2') },
        { id: 'b', url: photo('#f5a3c2') },
      ],
    });
    await page.clock.install({ time: NOW });
    await openPairedBoard(page);
    await expect(page.getByText('Swim').filter({ visible: true }).first()).toBeVisible();
    await page.clock.fastForward('10:05');
    await expect(page.locator('.saver img')).toHaveCount(2);
    await expect(page).toHaveScreenshot('screensaver.png', { animations: 'disabled' });
  });

  test('settings', async ({ page }) => {
    await openPairedBoard(page);
    await page.getByRole('button', { name: 'Adult menu' }).click();
    for (const d of '2468') await page.getByRole('button', { name: d, exact: true }).click();
    await expect(page).toHaveURL(/\/adult\/review$/);
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByText('Leo').filter({ visible: true }).first()).toBeVisible();
    await page.addStyleTag({
      content: STEADY_CLOCK + '.weather { visibility: hidden !important; }',
    }); // real clock
    await shot(page, 'settings');
  });
});

// T-51: the phone shell's top bar on Today, and Settings reflowed to 390px.
test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  async function openPhone(page: Page): Promise<void> {
    await page.goto('/');
    await signIn(page, 'alex@example.com');
    await expect(page.getByRole('navigation', { name: 'Screens' })).toBeVisible();
  }

  test('phone today', async ({ page }) => {
    await openPhone(page);
    await expect(page.getByRole('region', { name: 'Grocery' }).getByRole('link')).toBeVisible();
    await shot(page, 'phone-today');
  });

  test('phone settings', async ({ page }) => {
    await openPhone(page);
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByText('Leo').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Pair a board' })).toBeVisible();
    await shot(page, 'phone-settings');
  });
});
