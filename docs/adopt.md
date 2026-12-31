# Move an existing household to Daylight

Use this when a household already runs an earlier version of this board (such as the
Moonlight project Daylight came from) and should switch to Daylight without moving data.

The household's data stays where it is. Daylight is deployed over the old board in the
**same Firebase project** and reads the **same** Google Sheet, calendars, task lists,
Firestore, and Storage. The Firebase project ID and board address do not change.

**Do not run `npm run setup` for this.** It can register a second web app and replace
your web configuration. If the browser API key changes, displays and phones lose their
sign-in and have to pair again.

Keep every value below out of the repository. The two configuration files are gitignored.
In the commands, replace `PROJECT` with your Firebase project ID and `SHEET_ID` with the ID
in your household sheet's URL.

## 1. Back up

- In Google Sheets, use **File → Make a copy** on the household sheet.
- In Google Calendar, use **Settings → Import & export → Export**.
- Keep the old board's checkout. It is the rollback.

## 2. Configure

Create `functions/.env.PROJECT`:

```sh
DAYLIGHT_SHEET_ID=SHEET_ID
```

Create `apps/board/.env.production.local` from `apps/board/.env.example`. Set
`VITE_DAYLIGHT_USE_EMULATORS=false` and copy the Firebase web values the old board uses.
Do not create a new web app.

Secret names are unchanged, so the Google connection, board PIN, and TinyPNG key carry over.

## 3. Update the sheet before deploying

```sh
npm ci
npm run build -w @daylight/shared
node scripts/bootstrap-sheet.ts --project PROJECT --sheet SHEET_ID
```

This adds what Daylight needs, including the **Inventory** tab, and leaves existing rows
and settings as they are. It must run first: Daylight reads every tab in one request, so
a missing tab stops the whole sheet sync. The old board ignores the additions.

The URL printed at the end must be your existing sheet. Stop if it is not.

`bootstrap-calendars.ts` is not needed. If you do run it, it keeps the calendars saved in
Settings, whatever they are called.

## 4. Deploy

The board version in `apps/board/package.json` must be higher than the one displays run now.

```sh
npx firebase deploy --project PROJECT --only firestore:rules,storage,functions,hosting
```

Answer **No** if Firebase asks to delete functions, then find out why before going on.

Afterwards, add the new version to the `releases` Remote Config parameter so open displays
and phones offer the update.

## 5. Check

- Firestore `syncStatus/sheets`, `calendars`, and `tasks` show `state: ok` with a new
  `lastSuccessAt` within five minutes.
- People, star balances, chores, meals, lists, and photos match what was there before.
- Complete and undo one chore. Both rows appear in the sheet's **Completions** tab.
- Displays and phones are still paired and signed in.

A few per-device choices reset once: Reduce motion, and dismissed install, alert, and
update prompts.

## Roll back

Deploy the old board from its own checkout to the same project. Both use the same data, so
nothing has to be restored. Leave the Inventory tab in place.

## Names

The sheet and calendars can keep their old names. Daylight finds them by ID. An external
agent such as KIDA may look for them by name, so rename them only when you update its
prompt. Rename them in place; never create replacements.
