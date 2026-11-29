# Daylight architecture

Status: draft for HUMAN CHECKPOINT 1a. This inherited architecture draft describes the target design; some capabilities remain planned.

## 1. Components

| Component                                                              | Runs on                                                                         | Owns                                                                                                                      | Talks to                                                                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Google stores**                                                      | Shared family Google account                                                    | All family data: Calendar, Sheets "Daylight DB", Tasks, Drive, Gmail                                                      | `functions/` and KIDA                                                                         |
| **Cloud Functions** (`functions/`, 2nd gen, TypeScript, `us-central1`) | Firebase                                                                        | Daylight's Google OAuth refresh token; sync jobs; write-back triggers (incl. proposal apply); weather; notify             | Google APIs, Firestore, FCM, Open-Meteo, Secret Manager                                       |
| **Firestore**                                                          | Firebase                                                                        | Read model (mirror of Google) + device writes (completions, list toggles, redemptions, proposed events, review decisions) | Board, phones, Functions                                                                      |
| **Board** (`apps/board`, Svelte 5 + Vite)                              | Fully Kiosk on the 27" Android 10 panel, WebView Chrome 111, portrait 1440×2560 | Nothing durable; offline cache only                                                                                       | Firestore listeners; one Functions callable (`unlockAdult`, see §4)                           |
| **Phone PWA** (same app, phone layout)                                 | Adults' phones                                                                  | Nothing durable                                                                                                           | Firestore; FCM for push                                                                       |
| **KIDA** (Muse agent, cloud; iPad Air is only a client)                | Muse                                                                            | Its prompt (`kida/KIDA.md`), schedules and its own Google access to the family account                                    | Google Calendar, Sheets, Tasks, Drive, Gmail directly; public ICS feed URLs. Never Firestore. |
| **Secret Manager**                                                     | GCP                                                                             | `GOOGLE_REFRESH_TOKEN`, `GOOGLE_OAUTH_CLIENT`, `BOARD_PIN_HASH`                                                           | Functions                                                                                     |

Hard rules this layout enforces:

- In this repo, only `functions/` calls Google APIs. The board never holds Google tokens. KIDA uses Muse's own Google access; the board sees its changes through sync like any other Google edit.
- The board reads Firestore only, writes a small allow-listed set of Firestore docs, and never uses FCM (no Play Services; web push doesn't work in WebView). Push is phones-only.
- Google is the system of record. If Firebase disappears, every piece of family data is still readable in stock Google apps. Firestore can be rebuilt from Google by a full resync.

## 2. Diagram

```mermaid
flowchart LR
  subgraph Google["Family Google account (system of record)"]
    CAL[Calendar<br/>Family · Meals · Countdowns · per person · ICS mirror · Holidays]
    SH[Sheets<br/>Daylight DB]
    TK[Tasks<br/>Grocery · Family To-Do · per adult]
    DR[Drive<br/>Daylight/Inbox · Recipes]
    GM[Gmail<br/>label Daylight/Import]
  end

  subgraph Firebase
    SYNC[Sync jobs<br/>calendar 5 min · sheets 2 min · tasks 2 min]
    WB[Write-back triggers]
    WX[Weather hourly]
    NT[Notify]
    FS[(Firestore<br/>read model + device writes)]
    SM[[Secret Manager]]
    ST[(Storage<br/>screensaver photos)]
  end

  KIDA[KIDA on Muse] -- "Muse's Google access<br/>kidaId · KIDA_Log" --> CAL & SH & TK & DR & GM
  KIDA -. "fetch public ICS URLs" .-> ICS[(School / team ICS feeds)]
  SYNC -- read --> CAL & SH & TK
  SYNC -- upsert/diff --> FS
  FS -- "create/update<br/>(completions, list toggles, redemptions,<br/>proposedEvents, review decisions)" --> WB
  WB --> CAL & SH & TK
  WX -- Open-Meteo --> FS
  NT -- FCM topic --> PH[Phone PWA]
  PH -- "upload · addPhoto (TinyPNG)" --> ST
  NT -- Gmail send digest --> GM
  FS <-- listeners / allow-listed writes --> BOARD[Board<br/>Fully Kiosk · Chrome 111]
  FS <-- listeners / adult writes --> PH
  SM -.-> SYNC & WB
```

## 3. Data flow

### 3.1 Google → Firestore (sync)

Scheduled functions (Cloud Scheduler) mirror Google into Firestore. Details and doc shapes are in `docs/data-model.md`.

| Job                        | Cadence                | Method                                                                                                                                                                                                                                | Target                                            |
| -------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `syncCalendars`            | every 5 min            | `events.list` with a stored `syncToken` per calendar; on HTTP 410, drop the token and full-resync that calendar. Expands recurring events (`singleEvents=true`) for today − 7 days … today + 60 days.                                 | `events/{calendarId_eventId}`                     |
| `syncSheets`               | every 2 min            | One `spreadsheets.values.batchGet` across all tabs. Rows are keyed by their `*_id` column; a doc is written only when its content hash changed; ids missing from the sheet are deleted from Firestore.                                | one collection per tab                            |
| `syncTasks`                | every 2 min            | `tasklists.list` + `tasks.list(showCompleted, showHidden, updatedMin)` per list                                                                                                                                                       | `lists/{listId}`, `lists/{listId}/items/{taskId}` |
| `addPhoto` / `deletePhoto` | callable (adult phone) | T-55: the phone uploads to Storage `uploads/{uid}/{id}`; `addPhoto` sends it through TinyPNG (fit 1440×2560, JPEG) into `photos/{id}.jpg`, adds its download-token URL to the list and deletes the upload. `deletePhoto` removes both | `photos/list`                                     |
| `syncWeather`              | hourly                 | Open-Meteo forecast for home + geocoded event locations (next 7 days)                                                                                                                                                                 | `weather/*`, `events/*.weather`                   |

Each job writes `syncStatus/{job}` (`lastSuccessAt`, `lastErrorAt`, `lastError`). The board shows a quiet "sync lag" badge from it (§6).

Budget: Sheets read quota is 60 reads/min/user. `syncSheets` uses 1 batchGet every 2 min, so 0.5/min, leaving the rest for write-back and KIDA. KIDA uses the same family account, so its Sheets reads count against the same per-user quota.

### 3.2 Device write-back (Firestore → Google)

The board and phones never call Google. They write a Firestore doc; a Functions trigger performs the Google write and the next sync confirms it.

| Device write                                              | Trigger does                                                                                                                                                                                                    | Idempotent by                                                                                            |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `completions/{completionId}` create                       | Append a Sheets `Completions` row; append a `Ledger` +stars row when the task has stars (an undo row appends the matching − row)                                                                                | `completionId` = `{date}_{taskId}_{memberId}`; the trigger checks the sheet for that id before appending |
| `lists/{listId}/items/{itemId}` toggle `checked` / create | `tasks.patch` (status) / `tasks.insert`; for a new item, the board's local doc is replaced by the Google task id                                                                                                | item id; `writeState` field (`pending` → `done` / `error`)                                               |
| `rewardRedemptions/{id}` create                           | Append a `Ledger` −cost row                                                                                                                                                                                     | redemption id = ledger `entry_id`                                                                        |
| `proposedEvents/{id}` create (4b)                         | Create the Calendar event as a person-created event (`source=board`)                                                                                                                                            | proposal id stored as private extended property `proposalId`                                             |
| `importQueue/{itemId}` decision (adult)                   | Apply `extracted_json` by `kind` (`docs/data-model.md` ImportQueue), log it to `KIDA_Log` with `actor=adult`, then mark the row `approved` / `rejected` (T-15)                                                  | `itemId`                                                                                                 |
| `settingsEdits/{id}` create (adult, T-29)                 | Patch the Settings row by `key` or the Family row by `member_id` (geocode `weather_location` via Open-Meteo into `lat,lon,label`); set `writeState`; the next `syncSheets` updates `settings/board` / `members` | edit id; latest `at` per target wins                                                                     |

Retries: triggers are configured with `retry: true`; Google 429/5xx back off exponentially and are retried. A write-back is never dropped: after the retry window, the doc keeps `writeState: error` and `syncStatus/writeback` goes red so an adult sees it.

### 3.3 KIDA → Google (directly)

KIDA works on the family's Google data through Muse's own Google access, as in the source spec. Daylight has no API for it: KIDA's edits reach the board through the normal sync (§3.1), the same way an edit in the Google Calendar app does, with 2–5 min lag.

**Decided 2026-11-16, replacing the draft Daylight API (`docs/daylight-api.md`, superseded).** Why: the API's only job was to enforce KIDA's rules on the server, and for one household that wasn't worth an HTTPS service, key auth, an idempotency store and Muse tool schemas.

What it costs, and how each rule is now held:

| Rule                                      | Now held by                                                                                                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Never edit or delete a person's item      | Prompt rule (`kida/KIDA.md`): ownership is `kidaId` on events, `origin=kida` on rows, `kida:` in task notes. Anything else becomes an ImportQueue proposal. The T-39 eval checks it. |
| Confidence routing (< 0.85 → ImportQueue) | Prompt rule                                                                                                                                                                          |
| Dry run                                   | KIDA reads Settings `kida_dry_run` and writes only `KIDA_Log` while it's `TRUE`                                                                                                      |
| Idempotency                               | KIDA searches for an existing `kidaId` / `kida:` tag before creating (same key rule as `packages/shared` `idempotencyKey`)                                                           |
| `KIDA_Log`                                | KIDA appends its own rows; `syncSheets` mirrors them to `kidaLog`                                                                                                                    |
| Google tokens                             | Muse holds its own Google access to the family account; Daylight's refresh token stays in Secret Manager for Functions only                                                          |

Recovery when KIDA gets one wrong: `KIDA_Log` has `before`/`after`; Calendar has trash; Sheets has version history; turning `kida_enabled` off stops every loop.

Other changes from the source spec, all following `PLAN.md`:

- Star posting on completion is a Functions write-back trigger (§3.2), not a KIDA loop. KIDA only announces milestones.
- KIDA reads Gmail and Drive by polling (`docs/kida-spec.md`), not with Gmail Pub/Sub watch channels; one less moving part, and 1–2 min latency is enough.
- FCM goes to phones only, not the board.

## 4. Auth model

| Actor                     | Identity                                             | How it's checked                                                                                                                                                                                                                                                                                                                                                  | Can do                                                                                                                                 |
| ------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Board device**          | Firebase anonymous auth uid                          | `devices/{uid}` exists (allow-list). An adult pairs a new board from phone Settings: the board shows its uid as a 6-character code; the adult approves it.                                                                                                                                                                                                        | Read all UI collections. Create `completions`, toggle/add list items, create `rewardRedemptions`. Nothing else, unless adult-unlocked. |
| **Board, adult-unlocked** | Same uid with a temporary claim                      | The lock icon asks for the PIN. The board calls the callable function `unlockAdult({pin})`. Functions compare against `BOARD_PIN_HASH` (scrypt) in Secret Manager and, on match, set custom claim `adultUntil = now + 10 min`. Rules check `request.auth.token.adultUntil > request.time`. 5 wrong PINs lock it for 15 min. The PIN hash never reaches the board. | Adult writes: review decisions, `proposedEvents`, board settings. Re-lock on timeout or the 2-min idle return to Home.                 |
| **Adult on phone**        | Firebase Auth, Google provider                       | Verified email is in `adultEmails/{email}`, which `syncSheets` builds from the `adult_emails` Settings row (H-5). This Google sign-in is Firebase Auth only; it grants no Google API scopes to the phone.                                                                                                                                                         | Read all; adult writes as above; register FCM tokens.                                                                                  |
| **KIDA**                  | Muse's Google connection to the family account       | Google OAuth, managed in Muse. Revoke it from the family account's Google security page.                                                                                                                                                                                                                                                                          | Whatever Muse's Google access allows; limited to its own items by `kida/KIDA.md`. No Firestore access.                                 |
| **Functions**             | Default service account + family OAuth refresh token | Secret Manager                                                                                                                                                                                                                                                                                                                                                    | Everything. Only principal that writes synced collections.                                                                             |

Kids never sign in. Kid mode (`/kid/:memberId`, 4b) runs under the board's device identity.

Google OAuth scopes held by Functions: `calendar`, `spreadsheets`, `tasks`, `drive` (needed to read the Inbox folder and move files; `drive.file` can't see files a person drops in), `gmail.modify` (read labeled mail, relabel), `gmail.send` (digest).

`firestore.rules` (T-19) is deny-by-default and encodes the table above.

## 5. Deployment shape

- One Firebase project on Blaze. Hosting serves `apps/board` dist; Fully Kiosk's start URL is the Hosting URL; Fully Kiosk is locked to that origin (the WebView gets no security patches).
- Functions are 2nd gen in `us-central1`, min instances 0. Scheduled jobs run in `America/Chicago`.
- Firestore offline persistence is on for the board, so a network drop shows cached data with the lag badge.

## 6. Failure modes

| Failure                                  | Detection                                                    | What the system does                                                                                                                                                                                          | What people see                                                                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Google API down / 5xx / 429              | Client error codes                                           | Exponential backoff (max 5 tries per run). Sync jobs skip the run and try next schedule. Write-back retries until it succeeds; never dropped. KIDA retries on its next run and leaves the source unprocessed. | Board keeps showing cached data. If `syncStatus` is older than 15 min, a quiet "Updated 18 min ago" badge appears in the top bar. Never a modal. |
| Refresh token revoked / `invalid_grant`  | Google client 400/401 `invalid_grant`                        | All jobs stop calling Google and set `syncStatus/google = {state: 'auth_failed'}`. Notify sends one push + email to adults: "Daylight lost access to Google. Run mint-token." (H-3 runbook).                  | Board: lag badge. Phone: banner in the adult menu.                                                                                               |
| Sync lag (job slow or stuck)             | `syncStatus.lastSuccessAt` age                               | Next run catches up (calendar via syncToken; sheets via full batchGet, so it is self-healing).                                                                                                                | Lag badge after 15 min.                                                                                                                          |
| Sync drift                               | Daily check: Firestore doc count vs. Sheet row count per tab | Full resync of that tab, logged.                                                                                                                                                                              | Nothing.                                                                                                                                         |
| Calendar `syncToken` expired (410)       | HTTP 410                                                     | Full resync of that calendar.                                                                                                                                                                                 | Nothing.                                                                                                                                         |
| Board offline                            | Firestore client offline                                     | Offline cache; writes queue locally and flush on reconnect (Firestore SDK). Fully Kiosk reloads on network loss.                                                                                              | Lag badge; checks still feel instant.                                                                                                            |
| Duplicate KIDA write (email reprocessed) | KIDA finds an item with the same `kidaId` / `kida:` tag      | KIDA updates its own item or does nothing; logs `replayed`.                                                                                                                                                   | Nothing.                                                                                                                                         |
| KIDA tries to edit a person's item       | Ownership check in KIDA's prompt (§3.3)                      | KIDA files an ImportQueue proposal instead. If it slips, `KIDA_Log` shows the before/after for an adult to undo.                                                                                              | Adult sees a card in Review.                                                                                                                     |
| Sheets edited by hand mid-sync           | Rows addressed by `*_id`, never position                     | Next sync picks it up. Ledger and Completions are append-only, so concurrent appends can't overwrite.                                                                                                         | Nothing.                                                                                                                                         |
| KIDA over budget / looping               | Daily token budget in KIDA (`docs/kida-spec.md`)             | KIDA stops non-essential loops for the day; an adult can set `kida_enabled` to `FALSE`.                                                                                                                       | Nothing on the board; adult gets a note in the evening rundown.                                                                                  |
| Firebase outage                          | —                                                            | None possible. Data is still in Google.                                                                                                                                                                       | Board shows the last cached state; family uses Google apps.                                                                                      |

## 7. Open questions for the household administrator (Checkpoint 1a)

1. **Board adult unlock** uses a callable Function (`unlockAdult`) so the PIN hash stays server-side and Firestore rules can trust the unlock. The alternative, a board-side PIN check, is simpler but lets anyone with devtools on the board skip it. Recommend the callable.
2. **Where KIDA's events land:** `Daylight · Family` with a private `members` property for color and filtering, not each person's own calendar. Keeps KIDA out of personal calendars. OK?
3. **Gmail polling vs. push:** KIDA polls every 2 min instead of a Pub/Sub watch. OK?
