# Daylight

An open-source family dashboard for a screen you already own.

Daylight brings a household calendar, chores, lists, and meals to a wall display and
adult phone layouts, with a photo screensaver managed from phone Settings. It is an independent project, unaffiliated with Skylight.

**Status: experimental.** This is an early source release, not a supported appliance
or an appliance with bundled support. Some documented architecture describes planned behavior;
see the code and tests for the current implementation.

Preview the [wall board](e2e/visual.spec.ts-snapshots/home-chromium-darwin.png)
and [phone app](e2e/visual.spec.ts-snapshots/phone-today-chromium-darwin.png)
with the fictional demo household.

## Get started

Install Node 22.18+ and run these commands from the Daylight directory:

```sh
npm ci
npm run setup
```

Choose **Local demo** to try a fictional household. Install Java 21+ first. The
command builds Daylight, starts the Firebase emulators, seeds sample data, and
prints the URL and pairing instructions. The demo PIN is **2468**.

To try phone onboarding on the same computer, open the demo in a second browser
profile and use a phone-sized viewport. Select **Sign in with Google**, then
**Add new account** in the emulator and enter `alex@example.com`. Use the pairing
code shown in the display profile. The demo sign-in uses a fictional account.

Choose **Household Firebase project** to provision or reuse your own project.
This path needs the Google Cloud CLI, a billing account, and a dedicated
household Google account. Photo upload setup uses Firebase Storage and a TinyPNG API key. The command explains the console steps for Firebase
sign-in and Google OAuth when you reach them. See [household setup](docs/setup.md).

## Pair a display and set up the household

Open Daylight on the display and on your phone. Sign in as an approved adult on
the phone, open **Settings → Pair a board**, and enter the display’s six-character
code. After the first display pairs, the phone opens **Set up your household**.

The checklist covers people and time zone, calendar, chores, rewards, kitchen
inventory, and dinner preferences. Save the changes you want in each section.
Use **Continue** to skip sections, or **Finish later** and resume from Settings.
The display opens as soon as it pairs. Subsequent displays share the same setup.

## Run your own household

Each household operates its own Firebase project and Google integration. The source
has no subscription fee; cloud infrastructure, kiosk software, hardware, and
optional AI services can have separate costs. This is not an offline-only app.

See [setup](docs/setup.md), [privacy](docs/privacy.md), and
[architecture](docs/architecture.md). KIDA is an optional external automation
integration; the dashboard and demo do not require it.

## Develop

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run compat
npm run test:emulators
```

For browser tests, install Playwright Chromium with `npx playwright install chromium`,
then run `bash scripts/get-chromium-111.sh` and `npm run test:e2e`.
Chrome 111 compatibility exists for a legacy Android panel. Prefer a maintained
browser and operating system for new installations.

Read [contributing](CONTRIBUTING.md) and [security](SECURITY.md) before opening an issue.
This is a community project without a support SLA or a promise to accept every feature.

## License

[Apache License 2.0](LICENSE). Third-party components retain their own licenses.
