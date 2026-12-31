# Household deployment

Run `npm ci` and `npm run setup` from a fresh Daylight directory. Select
**Household Firebase project**. The command provisions missing resources,
prepares the household spreadsheet and Grocery list, and deploys only after
showing the destination and getting confirmation. The steps below explain how
to resume or recover a manual installation.

The supported starting point is the local demo in README.md. Cloud deployment is an
advanced, manual setup and has not been verified as part of this source export.
Choose your own project ID, region, time zone, account, and spending limits. Defaults
currently assume us-central1 and America/Chicago; audit those before using another locale.

1. Read scripts/bootstrap-gcp.sh. Its --dry-run mode previews infrastructure actions.
   Provision your own Firebase/GCP project, billing, APIs, and Google sign-in settings.
   In Firebase Storage, create the default bucket in production mode. Use the
   actual bucket name from the Firebase console as `VITE_FIREBASE_STORAGE_BUCKET`.
   Daylight’s Storage rules check the adult allow-list in Firestore. The guided
   setup grants **Firebase Rules Firestore Service Agent** to the Storage service agent
   for the selected project. For a manual install, grant the same role to
   `service-<project-number>@gcp-sa-firebasestorage.iam.gserviceaccount.com`.
   No production project alias is shipped in .firebaserc.
2. Configure a Google OAuth client and consent screen. Review the requested scopes in
   functions/src/google/oauth.ts. scripts/mint-token.ts can store your account's refresh
   token and OAuth client in your project's Secret Manager. Keep downloaded client
   credentials outside the checkout. Check token lifetime and consent status for your setup.
3. Run scripts/bootstrap-sheet.ts and scripts/bootstrap-calendars.ts with an explicit
   --project value, following their usage comments. They create Google resources and
   household settings. Review settings and populate your household members and adult
   email allow-list before pairing a real display.
4. Store a unique BOARD_PIN_HASH in Secret Manager using the scrypt format documented
   by functions/src/adult.ts. Never deploy the demo PIN. Confirm the Functions service
   account has only the access it needs. Set the photo optimization key with
   `npx firebase functions:secrets:set TINYPNG_API_KEY --project <your-project-id>`.
   The setup command prompts for the key without putting it into the web config.
5. Copy apps/board/.env.example to apps/board/.env.local. Enter your Firebase web app
   configuration, then set VITE_DAYLIGHT_USE_EMULATORS=false. VITE_* values are embedded
   in browser code and must never contain server credentials. The demo remains the default.
6. Copy functions/.env.example to functions/.env.<your-project-id>, or let the sheet
   bootstrap script generate it. Keep it private. The sheet ID is DAYLIGHT_SHEET_ID.
7. Run the checks in README.md. Review Firestore and Storage rules, approved adult access, device
   pairing, and PIN behavior before entering real data. Build and deploy explicitly
   to your own project, for example `npx firebase deploy --project <your-project-id>`.
   This operation creates or updates cloud resources and can incur charges.
8. Use the production Hosting URL for the display. Verify synchronization and recovery
   behavior. Configure backups and billing alerts; alerts do not themselves cap spending.

Keep household configuration and credentials outside the public upstream. Update by
reviewing changes, backing up your data, running checks, and rebuilding with your own
configuration. Do not copy household environment files into contributions.

Optional KIDA instructions are in kida/SETUP.md. They require a separately configured
external agent host. No host subscription or account is included with Daylight.

## Set up the household

1. Sign in on the phone with the first adult Google account. Open the deployment URL
   on the wall display, then enter its six-character code under **Settings → Pair a board**.
2. The phone opens **Set up your household** after the first pairing. Confirm the time
   zone, add people, and create or select a family calendar. Calendars must be shared with
   the integration account. If the calendar has upcoming events, the next one appears
   in setup after its first sync.
3. Create a recurring chore and choose whether to configure rewards or hide the
   catalog. Add a kitchen item with its quantity, unit, and replacement level.
   Daylight offers **Add to Grocery** at or below that level.
4. Set the nights, foods to avoid, and prep time for the optional KIDA meal planner.
   The preferences are saved to the Settings sheet. KIDA uses them only when enabled.
   Existing meals are kept and the meal planner is not an allergy safety tool.

Use **Continue** to move past any of these steps. **Finish later** closes setup
and the phone offers to resume from Settings. Pair another display at any time.
Use the normal Calendar page to add events and Google Calendar for edits to an
entire series.

To switch a household from an earlier version of this board, follow
[Move an existing household](adopt.md) instead of the guided setup.

For existing Daylight deployments, rerun the guided setup to add the Inventory tab
and rewards visibility setting before deploying the new Functions. Existing rows and
calendar assignments are retained. Keep the previous release and back up the Sheet
before upgrading.

## Screensaver photos

An approved adult can add and delete photos from **Settings → Screensaver photos**
on their phone. Select **Photos** as the display’s screensaver. The local demo uses
Firebase Storage emulation and skips TinyPNG.

Photos show newest first. Turn on **Settings → Shuffle photos** to show them in random
order instead; every photo still appears once before any repeats.

When upgrading from a Drive-based screensaver, re-upload the photos you want in the
new album from phone Settings. The new album uses Firebase Storage. The upgrade
does not copy or delete the original images in Drive. Review any Firebase deploy
prompt about retired Drive photo functions in your Daylight project.
