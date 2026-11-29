// Seeds the Firestore emulator with synthetic data. Run: npm run seed (emulators running).
// Refuses to run without FIRESTORE_EMULATOR_HOST so it can never write to a real project.
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { zonedToUtc } from '@daylight/shared/time';

type Seed = Record<string, Record<string, Record<string, unknown>>>; // collection → id → doc

const fixture = new URL('./seed/emulator-seed.json', import.meta.url);

// [day offset from today, start "HH:MM" or null for all-day, minutes, title, memberIds, countdown?]
const DEMO_EVENTS: [number, string | null, number, string, string[], boolean?][] = [
  [0, '07:30', 60, 'Dentist', ['mem_alex']],
  [0, '16:30', 60, 'Swim', ['mem_mia']],
  [0, '18:00', 30, 'Pick up Mia', ['mem_jordan']],
  [0, '19:30', 60, 'PTA call', ['mem_alex']],
  [1, '09:00', 90, 'Soccer game', ['mem_leo']],
  [1, '12:30', 120, "Ava's party", ['mem_mia']],
  [1, '18:00', 90, 'Pizza night', []],
  // Today also gets an overlap (Piano beside Swim: split lanes) and a 6th event ("+2 more").
  [0, '16:30', 60, 'Piano', ['mem_leo']],
  [0, '15:00', 45, 'Grocery run', ['mem_jordan']],
  [3, '08:15', 30, 'Library day', ['mem_leo']],
  [3, '16:30', 60, 'Swim', ['mem_mia']],
  [4, '13:15', 30, 'Early pickup', ['mem_leo']],
  [4, '19:00', 90, 'Book club', ['mem_jordan']],
  [5, null, 1, 'Field trip', ['mem_mia']],
  [5, '17:30', 60, 'Soccer practice', ['mem_leo']],
  [6, '09:00', 60, 'Haircut', ['mem_jordan']],
  [10, null, 1, "Trip to Grandma's", [], true],
];

/** A week of synthetic events around today (America/Chicago), so Home always has data. */
export function demoEvents(now = new Date()): Record<string, Record<string, unknown>> {
  const tz = 'America/Chicago';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
  const day = (n: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  return Object.fromEntries(
    DEMO_EVENTS.map(([offset, at, minutes, title, memberIds, countdown = false], i) => {
      const date = day(offset);
      const startMs = zonedToUtc(`${date}T${at ?? '00:00'}`, tz).getTime();
      const endMs = at
        ? startMs + minutes * 60_000
        : zonedToUtc(`${day(offset + 1)}T00:00`, tz).getTime();
      const iso = (ms: number) => new Date(ms).toISOString();
      const doc = {
        calendarId: 'demo',
        eventId: `ev${i}`,
        title,
        allDay: at === null,
        start: at ? iso(startMs) : date,
        end: at ? iso(endMs) : day(offset + 1),
        startMs,
        endMs,
        memberIds,
        countdown,
        status: 'confirmed',
      };
      return [`demo_ev${i}`, doc];
    }),
  );
}

// [day offset from today, slot, recipeId or null, free-text title or null, cook memberId or null]
const DEMO_MEALS: [number, string, string | null, string | null, string | null][] = [
  [-1, 'dinner', 'rcp_soup', null, 'mem_jordan'],
  [0, 'dinner', 'rcp_tacos', null, 'mem_alex'],
  [0, 'lunch', null, 'Leftover soup', null],
  [1, 'dinner', null, 'Pizza night', null],
  [2, 'dinner', 'rcp_pasta', null, 'mem_jordan'],
  [3, 'breakfast', 'rcp_pancakes', null, 'mem_alex'],
  [3, 'dinner', 'rcp_soup', null, 'mem_alex'],
  [5, 'dinner', 'rcp_tacos', null, null],
];

/** Meals around today (America/Chicago), id `{date}_{slot}` as in the MealPlan tab. */
export function demoMeals(now = new Date()): Record<string, Record<string, unknown>> {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now);
  return Object.fromEntries(
    DEMO_MEALS.map(([offset, slot, recipeId, title, cook]) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + offset);
      const date = d.toISOString().slice(0, 10);
      const meal = {
        mealId: `${date}_${slot}`,
        date,
        slot,
        ...(recipeId ? { recipeId } : {}),
        ...(title ? { title } : {}),
        ...(cook ? { cook } : {}),
        origin: 'person',
      };
      return [meal.mealId, meal];
    }),
  );
}

/**
 * ImportQueue proposals for Review (T-27), relative to `now`: a new event from an email, a
 * person's event moved (before → after on demo_ev1, today's Swim), a list item from a photo,
 * and a check. Synthetic text only.
 */
export function demoImports(now = new Date()): Record<string, Record<string, unknown>> {
  const tz = 'America/Chicago';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
  const day = (n: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const at = (n: number, hm: string) => zonedToUtc(`${day(n)}T${hm}`, tz).toISOString();
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  const item = (
    itemId: string,
    minutesAgo: number,
    rest: Record<string, unknown>,
  ): [string, Record<string, unknown>] => [
    itemId,
    { createdAt: ago(minutesAgo), status: 'pending', sourceSnippet: '', ...rest },
  ];
  return Object.fromEntries([
    item('imq_demo_check', 30, {
      kind: 'other',
      source: 'check:double-booking',
      extracted: {
        title: 'Two rides at 4:30 today',
        note: 'Swim (Mia) and Piano (Leo) both start at 4:30, and only Jordan is free.',
      },
      confidence: 1,
      reason: 'check',
    }),
    item('imq_demo_swim', 120, {
      kind: 'event',
      source: 'gmail:demo-swim',
      sourceSnippet:
        'Westside Swim: this week’s meet starts at 9:00 AM at Westside Pool. Swimmers should arrive by 8:30 for warm-ups, and please bring a team cap.',
      extracted: {
        calendar: 'family',
        title: 'Swim meet',
        start: at(4, '09:00'),
        end: at(4, '11:00'),
        allDay: false,
        members: ['mem_mia'],
        location: 'Westside Pool',
      },
      confidence: 0.62,
      reason: 'low_confidence',
    }),
    item('imq_demo_move', 300, {
      kind: 'event_change',
      source: 'gmail:demo-coach',
      sourceSnippet: 'Coach note: practice moves to 5:00 today because of pool maintenance.',
      targetRef: 'event:demo/ev1',
      extracted: { start: at(0, '17:00'), end: at(0, '18:00') },
      confidence: 0.9,
      reason: 'human_owned',
    }),
    item('imq_demo_glue', 1500, {
      kind: 'list_item',
      source: 'photo:demo-flyer',
      sourceSnippet: 'Art project due Friday. Please send glue sticks and poster board.',
      extracted: { list: 'Grocery', title: 'Glue sticks', aisle: 'household' },
      confidence: 0.55,
      reason: 'low_confidence',
    }),
  ]);
}

export async function seed(db: Firestore, now = new Date()): Promise<number> {
  if (!process.env['FIRESTORE_EMULATOR_HOST']) {
    throw new Error('FIRESTORE_EMULATOR_HOST is not set; refusing to seed a real project.');
  }
  const data = JSON.parse(readFileSync(fixture, 'utf8')) as Seed;
  data['events'] = demoEvents(now);
  data['mealPlan'] = demoMeals(now);
  data['importQueue'] = demoImports(now);
  // Meal ids carry their date, so a seed for another day would leave the old week behind.
  await db.recursiveDelete(db.collection('mealPlan'));
  const batch = db.batch();
  let count = 0;
  for (const [collection, docs] of Object.entries(data)) {
    for (const [id, doc] of Object.entries(docs)) {
      batch.set(db.collection(collection).doc(id), doc); // set, not add: re-runs don't duplicate
      count++;
    }
  }
  await batch.commit();
  return count;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = initializeApp({ projectId: process.env['GCLOUD_PROJECT'] ?? 'demo-daylight' });
  seed(getFirestore(app)).then(
    (n) => console.log(`Seeded ${n} docs.`),
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    },
  );
}
