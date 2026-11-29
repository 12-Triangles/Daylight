# KIDA spec

Status: revised 2026-11-16. The Daylight API was dropped. KIDA (the optional household assistant) is a Muse agent in the cloud; the iPad Air is only a client. KIDA works on the family's Google data **directly**, through Muse's own Google access. Its system prompt is `kida/KIDA.md`, which is the operational version of this spec; keep the two in step. The board shows KIDA's changes through the normal sync (`docs/architecture.md` §3.1, §3.3). Stage 5 (T-32–T-39) sets it up and evaluates it.

## 1. Loops

All times are America/Chicago. Muse owns the schedules. Every loop starts by reading the Settings tab and exits right away if `kida_enabled` isn't `TRUE`.

| Loop                          | Cadence                      | What it does                                                                                                                                                                                                                                                                                                              | Google                                                                                                                                                         | LLM?       |
| ----------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **Email import** (T-33)       | Continuous: poll every 2 min | For each new labeled message: read it and any PDF/image attachments, extract events, list items and recipes with a confidence per item, write or propose each one, then move the message to `Daylight/Import/Done`.                                                                                                       | Gmail read + relabel; Calendar `Daylight · Family` (find prior KIDA event for this thread by `source`); Tasks `Grocery`; Sheets Recipes, ImportQueue, KIDA_Log | yes        |
| **Drive Inbox import** (T-34) | Continuous: poll every 5 min | Same extraction for flyers, schedules and PDFs. Fridge photos → up to 3 recipe suggestions as ImportQueue `kind=recipe`, never direct writes. Move the file to `Inbox/Processed`.                                                                                                                                         | Drive `Daylight/Inbox`; same writes as above                                                                                                                   | yes        |
| **ICS mirror** (T-35)         | Every 15 min                 | Fetch each URL in Settings `ics_feeds` (public URLs). Diff by UID against `Daylight · School & Teams` events with `source=ics:<feed>:<uid>`. Create or update changed events (ICS key rule) and cancel KIDA events the feed dropped. Deterministic.                                                                       | Calendar `Daylight · School & Teams`; KIDA_Log                                                                                                                 | no         |
| **Checks** (T-38)             | Every 15 min, 06:00–22:00    | Next 48 h: double-bookings for one member; pickups/drop-offs with no adult assigned; outdoor events with precip ≥ 60% or a low under 40°F. Each new finding → one ImportQueue row (`reason=check`, keyed so it fires once) and, if within 12 h, one email alert. Detection is rule-based; the LLM only words the message. | Calendar (all Daylight + person calendars, read); ImportQueue; Gmail send                                                                                      | words only |
| **Morning rundown** (T-36)    | Daily 06:30                  | Today's events by person, dinner, chores due, weather, pending Review count. Adults only.                                                                                                                                                                                                                                 | Calendar, Sheets MealPlan/Chores/Completions/ImportQueue (read); Gmail send                                                                                    | yes        |
| **Evening preview** (T-36)    | Daily 19:30                  | Tomorrow preview + unfinished chores today, by kid. Nudge is one line, never repeated the same night.                                                                                                                                                                                                                     | same reads; Gmail send                                                                                                                                         | yes        |
| **Weekly planner** (T-37)     | Sunday 16:00                 | Fill empty Mon–Sun dinner slots from Recipes, weighted by calendar load (busy nights → `quick` tags). Push missing ingredients to Grocery. Flag empty nights. Then send a week-ahead summary.                                                                                                                             | Sheets Recipes, MealPlan (`origin=kida`, `source=plan:<yyyy-ww>`); Calendar (read); Tasks `Grocery`; Gmail send                                                | yes        |
| **Monthly summary** (T-37)    | 1st of month 09:00           | Stars earned/redeemed per kid, habit streaks, KIDA activity counts (written/proposed/refused).                                                                                                                                                                                                                            | Sheets Ledger, Completions, Habits, KIDA_Log (read); Gmail send                                                                                                | yes        |
| **Housekeeping**              | Daily 03:00                  | Mark its own pending ImportQueue rows `expired` once their date has passed.                                                                                                                                                                                                                                               | Sheets ImportQueue                                                                                                                                             | no         |

All messages go by email from the family account to Settings `notify_digest_email`. Phone push (FCM) belongs to Functions and is used only for Functions' own alerts (T-18).

Star posting on completion isn't a KIDA loop; Functions do it on write-back (`docs/architecture.md` §3.2). KIDA only mentions milestones in rundowns.

## 2. Extraction and the confidence threshold

- One extraction prompt per source item returns a list of candidates: `{kind: event|list_item|recipe, fields…, memberIds, confidence, evidence}`, where `evidence` is the quoted span the candidate came from.
- **Threshold 0.85.** A candidate with confidence ≥ 0.85 is written to Google. Anything lower goes to ImportQueue with `reason=low_confidence` and `extracted_json` in the shape for its `kind` (`docs/data-model.md` ImportQueue). KIDA never rounds up.
- Confidence must drop below the threshold when: the date or time is inferred rather than stated; the member can't be matched to a Family name; the year is ambiguous. A change to an event KIDA doesn't own always becomes `kind=event_change`, whatever the confidence.
- Updates: when an email changes an event KIDA already created (same thread, "moved to 10:00"), KIDA finds it by its `source` / `kidaId` extended property and updates it. If the event has lost its `kidaId` (a person recreated it) it's person-owned, so KIDA files a proposal.
- `memberIds` come from matching names in the text to Family names. School emails addressed to the family with no child named → `members` empty (family color).

## 3. Guardrails

All guardrails are prompt rules in `kida/KIDA.md`. The T-39 eval tests them, and `KIDA_Log` makes every slip visible and undoable.

1. **Never delete or edit items a person created.** Ownership is a `kidaId` extended property on events, `origin=kida` on Sheets rows, and a `kida:<key8>` tag in Tasks notes. Anything else gets an ImportQueue proposal (`reason=human_owned`).
2. **Never RSVP, accept invites, or reply to email.** KIDA sends mail only to `notify_digest_email`.
3. **Family only.** No messages to anyone outside `notify_digest_email`.
4. **No photos of kids sent for extraction.** Drive Inbox is for documents and fridge photos. A cheap vision pre-check runs first. If people are in the image, KIDA skips it, files an ImportQueue `kind=other` row with the snippet "Skipped: photo with people", and moves the file to Processed.
5. **Idempotent.** Key rule: `sha256(source + "\n" + normalizedTitle + "\n" + start)`; ICS events use `sha256("ics:" + feedId + "\n" + uid + "\n" + recurrenceId)`. This is the same as `packages/shared` `idempotencyKey` / `icsKey`. KIDA searches for the key before creating anything.
6. **Logged.** Every write, proposal, refusal and dry run gets a `KIDA_Log` row.
7. **Dry run first.** While Settings `kida_dry_run = TRUE`, KIDA writes only `KIDA_Log` rows (`outcome=dry_run`). the household administrator sets it to `FALSE` at HUMAN CHECKPOINT 3 (eval ≥ 9/10 correct, zero duplicates across two runs, zero edits to non-KIDA items).
8. **Quiet hours.** No messages during Settings `sleep_window`, except alerts for events in the next 2 h.
9. **Off limits.** Each person's own calendar, `Daylight · Meals`, Completions, Ledger. Never written.
10. **Kids never see KIDA.** KIDA badges render only in adult views, and rundown copy never addresses kids.

## 4. Token budget

Daily cap **400k tokens** (input + output, all loops), tracked by KIDA in Muse. Expected use ≈ 150k.

| Loop            | Expected / day                                   | Notes                                                 |
| --------------- | ------------------------------------------------ | ----------------------------------------------------- |
| Email import    | 10 messages × 8k = 80k                           | Bodies trimmed to the first 12k tokens                |
| Drive Inbox     | 3 files × 8k = 24k                               | Images downscaled to 1600 px long edge before sending |
| Checks          | 96 runs, LLM only on a new finding ≈ 5 × 1k = 5k | Detection is code                                     |
| Rundowns        | 2 × 6k = 12k                                     |                                                       |
| Weekly planner  | 40k on Sundays ≈ 6k/day averaged                 |                                                       |
| Monthly summary | 20k once                                         |                                                       |

At 80% of the cap: stop Drive import and the planner for the day. Email import continues, but every candidate goes to ImportQueue without extraction retries. At 100%: only ICS mirror and checks (no LLM) run, and the evening preview includes one line: "KIDA hit its daily limit." Muse records the day's total; the monthly summary reports it.

## 5. Failure handling

| Signal from Google                          | KIDA does                                                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 429 / rate limited                          | Waits, then retries the same write (same key)                                                             |
| 5xx / unavailable                           | Retries next poll; doesn't mark mail or files done                                                        |
| Auth failure (Muse's Google access revoked) | Stops all writes for the day. If it can still send mail, it tells the adults; otherwise Muse surfaces it. |
| Item already exists with the same key       | Normal; logs `replayed`, continues                                                                        |
| Target turns out to be person-owned         | Files a proposal, logs `proposed`, continues. Never retries with a changed body to get around it.         |

A source item is marked done only after every candidate from it was written, proposed or replayed.

## 6. What T-39 measures

Per-field precision on `kida/evals/fixtures` (10 emails, 3 flyers; H-9): title, date, time, member. Pass = ≥ 9/10 emails with all four right, zero duplicate events across two runs, and zero writes to person-owned items (every such attempt shows `proposed` in KIDA_Log).
