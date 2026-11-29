# Setting up KIDA in Muse (T-32)

KIDA runs in Muse, not in this repo, so these steps are done by hand in Muse. They end with
one dry run of every job, which `scripts/check-kida-dry-run.ts` then checks. Nothing here
writes real data: the dry run writes only `KIDA_Log` rows.

Prereq: H-8 (Muse is connected to the family Google account: Calendar, Sheets, Tasks, Drive, Gmail).

## 1. System prompt

Set KIDA's system prompt to the whole of `kida/KIDA.md` from `main`. Paste it again whenever
that file changes.

## 2. Check Muse's Google tools (no writes)

Send KIDA this message, and paste its answer into `docs/blockers.md` under "KIDA tools (T-32)":

> Don't run any job and don't write anything. Look at the Google tools you have and answer
> yes or no for each, quoting the tool and parameter name that does it:
>
> 1. Create and update a Calendar event with private extended properties (`kidaId`, `source`, `members`).
> 2. Search a calendar's events by a private extended property (e.g. `kidaId=<key>`).
> 3. Read a Sheets tab with its header row, so you can find a row by its `*_id` column.
> 4. Update one row in place (a cell range like `MealPlan!A12:H12`) and append rows to a tab.
> 5. Edit a Google Tasks task's `notes`, and add a task to a list by name.
> 6. Add and remove Gmail labels on a message, and read its attachments.
> 7. Move a Drive file between folders, and read an image or PDF from Drive.
> 8. Send an email from the family account.
> 9. Run a job on a schedule (every 2 min, every 15 min, daily at a time, Sundays, the 1st).
> 10. Fetch a public URL (for ICS feeds).

Any "no" is a gap. For each, the fix is either a Muse tool or connector, or a change to the
job in `kida/KIDA.md` (for example, no #2 means KIDA must keep its own key index). Rules 3
and 5 in `KIDA.md` depend on #1 and #2, so those two must be yes before T-33.

## 3. Turn on the dry run

In the Daylight DB `Settings` tab:

- `kida_dry_run` = `TRUE` (it must stay `TRUE` until HUMAN CHECKPOINT 3)
- `kida_enabled` = `TRUE` (KIDA stops before every job while it's `FALSE`)

Write down the time (e.g. `2026-11-17T12:00:00-06:00`). The check reads everything from
then on.

## 4. Run every job once

Ask KIDA to run each job now, one message per job:

> Run the `<job>` job now.

Jobs: `email_import`, `drive_import`, `ics_mirror`, `checks`, `morning_rundown`,
`evening_preview`, `weekly_planner`, `monthly_summary`, `housekeeping`.

Each run must log a `run:<job>` row in `KIDA_Log`, even with nothing to do (KIDA.md rule 6).
To make the imports do real work, first label one school email `Daylight/Import` and drop
one flyer into Drive `Daylight/Inbox`; in a dry run they stay where they are.

## 5. Check it

```bash
node scripts/check-kida-dry-run.ts --project <project-id> --since <the time from step 3>
```

It fails if a job has no `run:` row, or if since that time KIDA wrote anything except
`KIDA_Log` `dry_run` rows. Anything else counts as a failure: a row with another outcome, an
appended ImportQueue row, an `origin=kida` row, a Calendar event or task KIDA tagged, or any
sent email. It needs your gcloud login, the same as `bootstrap-sheet.ts`.

When it prints "Dry run clean", T-32 is done. Leave `kida_dry_run` = `TRUE`. T-33 onward
build the real jobs, and T-39's eval decides at Checkpoint 3 when it goes `FALSE`.
