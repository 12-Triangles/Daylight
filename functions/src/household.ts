import { FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { parseSheetRow, PERSON_COLORS, SHEET_TABS, toSnake } from '@daylight/shared';
import { google, GOOGLE_SECRETS } from './google/client.ts';
import { appendRows, readTabs, updateRowById } from './google/sheets.ts';
import { hashOf } from './sync/sheets-model.ts';
import { sheetId } from './sync/sheets.ts';
import { db } from './writeback/job.ts';
import { rowCells } from './writeback/apply-model.ts';

const tables = ['Chores', 'Routines', 'Rewards', 'Inventory', 'Family'] as const;
type Table = (typeof tables)[number];
const validId = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);

export const householdSettings = onCall(
  { secrets: GOOGLE_SECRETS, maxInstances: 1, concurrency: 1 },
  async (request) => {
    const store = db();
    const auth = request.auth;
    const email = auth?.token.email?.toLowerCase();
    const verifiedAdult =
      auth?.token.email_verified === true &&
      email &&
      !email.includes('/') &&
      (await store.doc(`adultEmails/${email}`).get()).exists;
    const unlockedBoard =
      auth &&
      typeof auth.token['adultUntil'] === 'number' &&
      auth.token['adultUntil'] > Date.now() &&
      (await store.doc(`devices/${auth.uid}`).get()).exists;
    if (!verifiedAdult && !unlockedBoard)
      throw new HttpsError('permission-denied', 'Unlock adult settings first.');

    const data = request.data as Record<string, unknown> | null;
    const action = data?.['action'];
    const setup = store.doc('householdSetup/progress');
    if (
      action === 'setupProgress' ||
      action === 'mealPreferences' ||
      action === 'householdTimezone'
    ) {
      if (!verifiedAdult)
        throw new HttpsError('permission-denied', 'Sign in on your phone as an approved adult.');
      if (action === 'setupProgress') {
        const step = data?.['step'];
        if (typeof step !== 'number' || !Number.isInteger(step) || step < 0 || step > 5)
          throw new HttpsError('invalid-argument', 'Unknown setup step.');
        await setup.set(
          { step, ...(data?.['finished'] === true ? { finished: true } : {}) },
          { merge: true },
        );
        return {};
      }
    }
    const demo =
      process.env['FUNCTIONS_EMULATOR'] === 'true' &&
      process.env['GCLOUD_PROJECT'] === 'demo-daylight';
    const spreadsheet = demo ? '' : sheetId.value();
    if (!demo && !spreadsheet)
      throw new HttpsError('failed-precondition', 'Set up the household Sheet first.');
    const api = demo ? undefined : google();
    async function setting(key: string, value: string) {
      if (!api) return;
      if (!(await updateRowById(api.sheets, spreadsheet, 'Settings', 'key', key, { value })))
        await appendRows(api.sheets, spreadsheet, 'Settings', [{ key, value }], { retry: false });
    }
    if (action === 'householdTimezone') {
      const timezone = data?.['timezone'];
      if (typeof timezone !== 'string' || timezone.length > 80)
        throw new HttpsError('invalid-argument', 'Choose a valid time zone.');
      try {
        new Intl.DateTimeFormat('en', { timeZone: timezone });
      } catch {
        throw new HttpsError('invalid-argument', 'Choose a valid time zone.');
      }
      await setting('timezone', timezone);
      await store.doc('settings/board').set({ timezone }, { merge: true });
      return {};
    }
    if (action === 'mealPreferences') {
      const nights: unknown = data?.['nights'];
      const avoid = data?.['avoid'];
      const minutes = data?.['minutes'];
      const allowed = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      if (
        !Array.isArray(nights) ||
        nights.length > 7 ||
        nights.some((night) => typeof night !== 'string' || !allowed.includes(night)) ||
        typeof avoid !== 'string' ||
        avoid.length > 400 ||
        typeof minutes !== 'number' ||
        !Number.isInteger(minutes) ||
        minutes < 0 ||
        minutes > 240
      )
        throw new HttpsError(
          'invalid-argument',
          'Check the dinner nights, foods, and cooking time.',
        );
      const meals = { nights: [...new Set(nights)], avoid: avoid.trim(), minutes };
      await setting('meal_preferences', JSON.stringify(meals));
      await setup.set({ meals }, { merge: true });
      return {};
    }
    if (data?.['action'] === 'visibility' && typeof data['visible'] === 'boolean') {
      await setting('show_rewards_in_chores', data['visible'] ? 'TRUE' : 'FALSE');
      await store
        .doc('settings/board')
        .set({ showRewardsInChores: data['visible'] }, { merge: true });
      return {};
    }
    if (data?.['action'] === 'calendars') {
      if (!api)
        return { calendars: [{ id: 'demo', name: 'Demo family calendar', writable: true }] };
      const calendars = [];
      let pageToken: string | undefined;
      do {
        const { data: page } = await api.calendar.calendarList.list({ pageToken });
        for (const cal of page.items ?? []) {
          if (cal.id && cal.summary && cal.accessRole !== 'freeBusyReader')
            calendars.push({
              id: cal.id,
              name: cal.summary,
              writable: ['owner', 'writer'].includes(cal.accessRole ?? ''),
            });
        }
        pageToken = page.nextPageToken ?? undefined;
      } while (pageToken);
      return { calendars };
    }
    if (data?.['action'] === 'calendar') {
      let writable: boolean | undefined;
      const { memberId, calendarId, name } = data;
      if (
        (memberId !== 'family' && !validId(memberId)) ||
        typeof calendarId !== 'string' ||
        calendarId.includes('/') ||
        calendarId.length > 500
      )
        throw new HttpsError('invalid-argument', 'Choose a calendar and who it belongs to.');
      const member = memberId === 'family' ? undefined : store.doc(`members/${memberId}`);
      if (member && !(await member.get()).get('active'))
        throw new HttpsError('not-found', 'Member unavailable.');
      let selected = calendarId;
      if (name !== undefined) {
        if (!api || typeof name !== 'string' || !name.trim() || name.length > 100)
          throw new HttpsError(
            'invalid-argument',
            'Enter a calendar name in a connected household.',
          );
        const description = 'Created by Daylight';
        const existing = (
          await api.calendar.calendarList.list({ showHidden: true, maxResults: 250 })
        ).data.items?.find(
          (cal) =>
            cal.accessRole === 'owner' &&
            cal.summary === name.trim() &&
            cal.description === description,
        );
        selected =
          existing?.id ??
          (
            await api.calendar.calendars.insert(
              { requestBody: { summary: name.trim(), description } },
              { retry: false },
            )
          ).data.id ??
          '';
        if (!selected)
          throw new HttpsError('internal', 'Calendar creation could not be confirmed.');
      }
      if (api && selected) {
        const { data: cal } = await api.calendar.calendarList.get({ calendarId: selected });
        writable = cal.accessRole === 'owner' || cal.accessRole === 'writer';
        if (!cal.accessRole || cal.accessRole === 'freeBusyReader')
          throw new HttpsError(
            'permission-denied',
            'Share events with the household Google account first.',
          );
      }
      if (writable !== undefined && selected)
        await store.doc(`calendarAccess/${selected}`).set({ writable });
      if (member) {
        if (
          api &&
          !(await updateRowById(api.sheets, spreadsheet, 'Family', 'member_id', String(memberId), {
            calendar_id: selected,
          }))
        )
          throw new HttpsError('not-found', 'Member no longer exists.');
        await member.update({ calendarId: selected });
      } else {
        await setting('calendar_id_family', selected);
        await store
          .doc('settings/board')
          .set({ calendarIds: { family: selected } }, { merge: true });
      }
      return {};
    }
    if (data?.['action'] === 'grocery') {
      const id = data['id'];
      if (!validId(id)) throw new HttpsError('invalid-argument', 'Choose an inventory item.');
      const item = SHEET_TABS.Inventory.schema.safeParse(
        (await store.doc(`inventory/${id}`).get()).data(),
      );
      if (!item.success || !item.data.active || item.data.quantity > item.data.replacementLevel)
        throw new HttpsError('failed-precondition', 'This item is no longer low.');
      const lists = await store.collection('lists').where('kind', '==', 'grocery').limit(1).get();
      const list = lists.docs[0];
      if (!list) throw new HttpsError('failed-precondition', 'Set up a Grocery list first.');
      const items = list.ref.collection('items');
      const already = await store.runTransaction(async (tx) => {
        const unchecked = await tx.get(items.where('checked', '==', false));
        const title = item.data.title;
        if (
          unchecked.docs.some(
            (doc) => String(doc.get('title')).trim().toLowerCase() === title.toLowerCase(),
          )
        )
          return true;
        tx.set(items.doc(`local_${items.doc().id}`), {
          title,
          checked: false,
          position: '00000000000000000000',
          kidaOwned: false,
          updatedAt: new Date().toISOString(),
          origin: verifiedAdult ? 'phone' : 'board',
          writeState: demo ? 'done' : 'pending',
        });
        return false;
      });
      return { already };
    }
    const table = data?.['table'] as Table;
    if (data?.['action'] !== 'save' || !tables.includes(table) || !validId(data['id']))
      throw new HttpsError('invalid-argument', 'Unknown household setting.');
    const tab = SHEET_TABS[table];
    const ref = store.doc(`${tab.collection}/${data['id']}`);
    const idColumn = toSnake(tab.idField);
    const currentRow =
      api &&
      (await readTabs(api.sheets, spreadsheet, [table]))[table]?.rows.find(
        (row) => row[idColumn] === data['id'],
      );
    const current = currentRow
      ? parseSheetRow(table, currentRow)
      : api
        ? undefined
        : (await ref.get()).data();
    const fields = data['fields'];
    if (!fields || typeof fields !== 'object' || Array.isArray(fields))
      throw new HttpsError('invalid-argument', 'Enter the record details.');
    const editable = { ...fields } as Record<string, unknown>;
    delete editable['origin'];
    if (table === 'Family') delete editable['calendarId'];
    const parsed = tab.schema.safeParse({
      ...current,
      ...editable,
      [tab.idField]: data['id'],
    });
    if (!parsed.success)
      throw new HttpsError('invalid-argument', 'Check the required fields and schedule.');
    const record = parsed.data;
    if ('color' in record && !(PERSON_COLORS as readonly string[]).includes(record.color))
      throw new HttpsError('invalid-argument', 'Choose a household color.');
    const assignees =
      'assignee' in record
        ? record.assignee.split(',').filter((id) => id !== '*')
        : 'eligibleMembers' in record
          ? record.eligibleMembers
          : [];
    if (editable['active'] !== false && assignees.length) {
      if (assignees.length > 12 || assignees.some((id) => !validId(id)))
        throw new HttpsError('invalid-argument', 'Choose valid household members.');
      const members = await store.getAll(...assignees.map((id) => store.doc(`members/${id}`)));
      if (
        members.some(
          (member) => !member.get('active') || (table === 'Rewards' && !member.get('isKid')),
        )
      )
        throw new HttpsError('invalid-argument', 'Choose active eligible members.');
    }
    for (const key of ['stars', 'starCost']) {
      const amount = (record as Record<string, unknown>)[key];
      if (typeof amount === 'number' && (amount < 0 || amount > 10000))
        throw new HttpsError('invalid-argument', 'Enter a star amount from 0 to 10,000.');
    }
    if (api) {
      const patch = rowCells(record);
      if (table === 'Chores' && 'recurrence' in editable && !editable['recurrence'])
        patch['recurrence'] = '';
      if (!(await updateRowById(api.sheets, spreadsheet, table, idColumn, data['id'], patch)))
        await appendRows(api.sheets, spreadsheet, table, [patch], { retry: false });
    }
    const mirror = JSON.parse(JSON.stringify(record)) as Record<string, unknown>;
    await ref.set({ ...mirror, hash: hashOf(mirror), syncedAt: FieldValue.serverTimestamp() });
    return { id: data['id'] };
  },
);
