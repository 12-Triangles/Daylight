// Shared e2e helpers: emulator admin access (demo-daylight only) and the DESIGN.md gates.
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { seed } from '../scripts/seed-emulator.ts';

// Admin SDK talks to the emulators only; these hosts must be set before it initialises.
process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080';
process.env['FIREBASE_AUTH_EMULATOR_HOST'] ??= '127.0.0.1:9099';
const app = getApps()[0] ?? initializeApp({ projectId: 'demo-daylight' });
export const db = getFirestore(app);
export const adminAuth = getAuth(app);

/** Seed, with the sleep window emptied so the night dim (T-28a) never covers a test. */
export async function seedEmulator(now?: Date): Promise<number> {
  const n = await seed(db, now);
  // The board shell reads pending settingsEdits (screensaver page, minutes), so none may leak.
  await db.recursiveDelete(db.collection('settingsEdits'));
  await db.doc('settings/board').update({ sleepWindow: { start: '00:00', end: '00:00' } });
  return n;
}

/** Pair the board on `page` as an adult would from a phone: write devices/{uid}. */
export async function pairBoard(page: Page): Promise<string> {
  const code = ((await page.locator('.pair-code').textContent()) ?? '').trim().slice(-6);
  expect(code).toHaveLength(6);
  const { users } = await adminAuth.listUsers(1000);
  const matches = users.filter((u) => u.uid.toUpperCase().startsWith(code));
  const [match] = matches;
  if (matches.length !== 1 || !match) throw new Error(`Expected one user for code ${code}`);
  const uid = match.uid;
  await db.doc(`devices/${uid}`).set({
    label: 'e2e board',
    pairedBy: 'alex@example.com',
    pairedAt: new Date().toISOString(),
  });
  return uid;
}

/** Fresh board (new anonymous uid), paired, on Home. */
export async function openPairedBoard(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Pair this board' })).toBeVisible();
  await pairBoard(page);
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
}

const board = { minText: 24, minTarget: 64 };
const phone = { minText: 16, minTarget: 44 };

/** DESIGN.md "Gates": axe (WCAG 2.1 AA), text floor, target floor, no horizontal scroll. */
export async function expectGates(page: Page, kind: 'board' | 'phone'): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  // Sheets fade in on a JS spring (motion.svelte.ts) and fade out over 160 ms; axe blends
  // opacity into its contrast maths, so gate only once every dialog and its ancestors are
  // fully opaque (a leaving dialog fades below 1, then is removed).
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[role="dialog"]')].every((d) => {
      for (let el: Element | null = d; el; el = el.parentElement)
        if (getComputedStyle(el).opacity !== '1') return false;
      return true;
    }),
  );
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual(
    [],
  );
  const gates = await page.evaluate(
    ({ minText, minTarget }) => {
      const out = {
        smallText: [] as string[],
        smallTargets: [] as string[],
        hScroll: document.documentElement.scrollWidth > innerWidth,
      };
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('svg, script, style, [aria-hidden="true"], [inert]')) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (ownText && fs < minText)
          out.smallText.push(`${el.tagName} "${el.textContent}" ${fs}px`);
        if (el.matches('button, a, input, [role="button"]') && !el.closest('.sr-only')) {
          if (r.width < minTarget || r.height < minTarget) {
            out.smallTargets.push(`${el.tagName} "${el.textContent}" ${r.width}×${r.height}`);
          }
        }
      }
      return out;
    },
    kind === 'board' ? board : phone,
  );
  expect(gates).toEqual({ smallText: [], smallTargets: [], hScroll: false });
}

/** Drives the Auth emulator's fake Google account chooser in the sign-in popup. */
export async function signIn(page: Page, email: string): Promise<void> {
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  const p = await popup;
  // The chooser lists earlier test accounts and re-renders as they load; retry the click.
  await expect(async () => {
    await p.locator('#add-account-button').click({ timeout: 2000 });
    await expect(p.locator('#email-input')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await p.locator('#email-input').fill(email);
  await p.locator('#sign-in').click();
}
