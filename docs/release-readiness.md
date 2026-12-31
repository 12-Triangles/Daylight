# Release readiness

This is a prepared source draft. No public repository or production deployment has
been created by this preparation.

## Prepared

- Daylight naming and npm workspace references.
- Apache-2.0 license and contribution guidance.
- Default demo project with regenerated synthetic emulator credentials.
- Household Firebase identifiers and tracked local configuration excluded.
- Explicit operator-supplied production browser configuration.
- Guided Firebase setup and the synthetic demo.
- Post-pairing phone checklist with shared progress and resume from Settings.
- Phone photo uploads and the redesigned Daylight album screensaver.
- Adult settings for chores, routines, people, inventory, calendars, and rewards.
- Privacy and security guidance, issue templates, and CI.
- Independent emulator test projects so synthetic fixtures cannot collide across suites.

## Preparation verification

The export is based on Moonlight main commit `e8706f6`. The fresh dependency
install, lint, type checking, production build, and legacy browser compatibility
checks passed. All 320 emulator tests passed. Six targeted browser checks passed
across current Chromium and Chromium 111, covering first pairing, resuming setup,
pairing a second display, and the phone Settings layout. Live Firebase
deployment and TinyPNG integration still need a fresh household project.

## Before public launch

- Check Daylight's repository, domain, and trademark availability. No name clearance
  has been performed. Keep Skylight comparisons factual and the identity independent.
- Review ownership and third-party licenses for source and distributed assets. npm
  dependencies retain their own licenses; the root license does not replace them.
- Review the 19 moderate dependency findings before publication. The November 29
  audit reported zero high or critical findings after the Firestore-specific gRPC
  override. This version is outside the current SDK’s declared gRPC range. The
  emulator and browser checks cover the updated dependency tree. Remove the
  override when Firebase ships a patched dependency and rerun those checks.
- Configure and verify a private security reporting channel in the public repository.
- Run the complete browser suite on current Chromium and the pinned Chromium 111.
- Test cloud deployment from a new household account/project using docs/setup.md.
  No cloud resources were provisioned or deployment tested during this preparation.

## First household pilot

Give one tester the source and README. Use a fresh Firebase project and a Google
account containing only test data. Ask them to install using the README alone and
record where they need help. The pilot passes when they can:

1. Run the demo without cloud credentials and recognize the phone and display roles.
2. Provision and deploy their project, sign in on a phone, and pair a display.
3. Connect or create a calendar and see the first event, set a weekly chore, and
   add a low-stock staple to Grocery.
4. Close setup and resume it from Settings, save dinner preferences, and pair
   another display without seeing the first-run checklist again.

Keep the terminal output and any confusing wording in the pilot notes. Use test
data and redact credentials, project identifiers, and household details before sharing.

## Household relationship

Daylight should become the upstream for shared fixes. Keep the Moonlight deployment's
environment files, cloud project aliases, credentials, and household data private.
The export changes configuration names from MOONLIGHT_* to DAYLIGHT_* and changes
Google resource names to Daylight. It is not an in-place migration of an existing
Moonlight household: do not run its bootstrap scripts against an existing household
without planning the resource and configuration migration. To switch one, follow
[Move an existing household](adopt.md).
