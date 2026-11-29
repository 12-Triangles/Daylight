#!/usr/bin/env bash
# Daylight GCP/Firebase bootstrap (PLAN.md T-0, run by a human for H-1).
#
# Creates the Firebase project, links billing (Blaze), enables Firestore, Auth,
# Hosting, FCM, Secret Manager and the Calendar/Sheets/Tasks/Drive/Gmail APIs.
# Billing acceptance and the OAuth client + consent screen can't be scripted;
# the script prints the exact console links and steps for those at the end.
#
# Idempotent: every create step checks first, so re-running is safe.
#
# Usage:
#   scripts/bootstrap-gcp.sh --project ID --billing-account XXXXXX-XXXXXX-XXXXXX [--region us-central1] [--dry-run]
# Env equivalents: DAYLIGHT_PROJECT_ID, DAYLIGHT_BILLING_ACCOUNT, DAYLIGHT_REGION.
# Optional, to enable the Auth Google provider from the script (re-run after
# creating the OAuth client): DAYLIGHT_OAUTH_CLIENT_ID, DAYLIGHT_OAUTH_CLIENT_SECRET.
#
# Prereqs: gcloud and firebase CLIs, both signed in as the family account
#   gcloud auth login && firebase login

set -euo pipefail

PROJECT_ID=${DAYLIGHT_PROJECT_ID:-}
BILLING_ACCOUNT=${DAYLIGHT_BILLING_ACCOUNT:-}
REGION=${DAYLIGHT_REGION:-us-central1}
DRY_RUN=false

usage() { sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; }

while [[ $# -gt 0 ]]; do
  case $1 in
    --project) PROJECT_ID=${2:?--project needs a value}; shift 2 ;;
    --billing-account) BILLING_ACCOUNT=${2:?--billing-account needs a value}; shift 2 ;;
    --region) REGION=${2:?--region needs a value}; shift 2 ;;
    --dry-run) DRY_RUN=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if $DRY_RUN; then
  # Placeholders so a dry run works with no real IDs.
  PROJECT_ID=${PROJECT_ID:-daylight-example}
  BILLING_ACCOUNT=${BILLING_ACCOUNT:-000000-000000-000000}
fi
[[ -n $PROJECT_ID ]] || { echo "Missing --project (or DAYLIGHT_PROJECT_ID)." >&2; exit 2; }
[[ $PROJECT_ID =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || { echo "Invalid project ID."; exit 2; }
[[ $BILLING_ACCOUNT =~ ^[A-Za-z0-9]{6}(-[A-Za-z0-9]{6}){2}$ ]] || { echo "Missing --billing-account (or DAYLIGHT_BILLING_ACCOUNT). Find it with: gcloud billing accounts list" >&2; exit 2; }

ACCESS_TOKEN=""

# Print a command, then run it unless --dry-run. The access token is masked in output.
run() {
  local shown="$*"
  [[ -n $ACCESS_TOKEN ]] && shown=${shown//$ACCESS_TOKEN/\$ACCESS_TOKEN}
  echo "+ $shown"
  $DRY_RUN || "$@"
}

# Check-before-create guard. In a dry run nothing is queried, so every step prints.
exists() {
  if $DRY_RUN; then echo "? (skipped if: $*)"; return 1; fi
  "$@" >/dev/null 2>&1
}

step() { printf '\n== %s\n' "$*"; }

if ! $DRY_RUN; then
  for cmd in gcloud firebase curl; do
    command -v "$cmd" >/dev/null || { echo "Missing $cmd on PATH." >&2; exit 1; }
  done
  account=$(gcloud auth list --filter=status:ACTIVE --format='value(account)')
  [[ -n $account ]] || { echo "No active gcloud account. Run: gcloud auth login" >&2; exit 1; }
  echo "gcloud account: $account (should be the family account)"
fi

step "1. GCP project $PROJECT_ID"
if ! exists gcloud projects describe "$PROJECT_ID"; then
  run gcloud projects create "$PROJECT_ID" --name="Daylight"
fi

step "2. Billing (Blaze): link $BILLING_ACCOUNT"
if ! exists sh -c "gcloud billing projects describe '$PROJECT_ID' --format='value(billingEnabled)' | grep -qx True"; then
  run gcloud billing projects link "$PROJECT_ID" --billing-account="$BILLING_ACCOUNT"
fi

step "3. Enable APIs"
# `services enable` is idempotent on its own. Beyond the H-1 list, 2nd-gen
# Functions need run/cloudbuild/artifactregistry/eventarc, and scheduled sync
# jobs need cloudscheduler/pubsub.
run gcloud services enable --project="$PROJECT_ID" \
  firebase.googleapis.com \
  firestore.googleapis.com \
  identitytoolkit.googleapis.com \
  firebasehosting.googleapis.com \
  firebasestorage.googleapis.com \
  fcm.googleapis.com \
  fcmregistrations.googleapis.com \
  secretmanager.googleapis.com \
  calendar-json.googleapis.com \
  sheets.googleapis.com \
  tasks.googleapis.com \
  drive.googleapis.com \
  gmail.googleapis.com \
  cloudfunctions.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  eventarc.googleapis.com \
  cloudscheduler.googleapis.com \
  pubsub.googleapis.com

step "4. Add Firebase to the project (also creates the default Hosting site)"
# Direct GET, not `firebase projects:list`: the list lags minutes behind addFirebase.
if ! exists sh -c "curl -fsS -H \"Authorization: Bearer \$(gcloud auth print-access-token)\" -H 'X-Goog-User-Project: $PROJECT_ID' https://firebase.googleapis.com/v1beta1/projects/$PROJECT_ID"; then
  run firebase projects:addfirebase "$PROJECT_ID"
fi

step "5. Firestore (native mode, $REGION)"
if ! exists gcloud firestore databases describe --database='(default)' --project="$PROJECT_ID"; then
  run gcloud firestore databases create --database='(default)' --location="$REGION" --type=firestore-native --project="$PROJECT_ID"
fi

step "6. Auth: Google sign-in provider"
IDP_URL="https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT_ID/defaultSupportedIdpConfigs"
if [[ -n ${DAYLIGHT_OAUTH_CLIENT_ID:-} && -n ${DAYLIGHT_OAUTH_CLIENT_SECRET:-} ]]; then
  if $DRY_RUN; then ACCESS_TOKEN='<token>'; else ACCESS_TOKEN=$(gcloud auth print-access-token); fi
  if ! exists curl -fsS -H "Authorization: Bearer $ACCESS_TOKEN" -H "X-Goog-User-Project: $PROJECT_ID" "$IDP_URL/google.com"; then
    # Body goes on stdin so the client secret never appears in the printed command.
    printf '{"enabled":true,"clientId":"%s","clientSecret":"%s"}' \
      "$DAYLIGHT_OAUTH_CLIENT_ID" "$DAYLIGHT_OAUTH_CLIENT_SECRET" |
      run curl -fsS -X POST "$IDP_URL?idpId=google.com" \
        -H "Authorization: Bearer $ACCESS_TOKEN" -H "X-Goog-User-Project: $PROJECT_ID" \
        -H "Content-Type: application/json" --data @-
    echo
  fi
  GOOGLE_PROVIDER_DONE=true
else
  echo "Skipped: set DAYLIGHT_OAUTH_CLIENT_ID and DAYLIGHT_OAUTH_CLIENT_SECRET (from console step B) and re-run, or use console step C."
  GOOGLE_PROVIDER_DONE=false
fi

cat <<EOF

== Console steps (manual; do these in order)

A. Billing acceptance / Blaze
   1. If step 2 failed or you have no billing account yet, create one and accept the terms:
        https://console.cloud.google.com/billing/create
      then re-run this script with --billing-account set (find it with: gcloud billing accounts list).
   2. Confirm the project shows the billing account:
        https://console.cloud.google.com/billing/linkedaccount?project=$PROJECT_ID
   3. Confirm Firebase shows the Blaze plan (accept any prompt shown):
        https://console.firebase.google.com/project/$PROJECT_ID/usage/details

B. OAuth consent screen + OAuth client (web)
   1. Branding: https://console.cloud.google.com/auth/branding?project=$PROJECT_ID
        App name "Daylight", support email and developer contact = the family account. Save.
   2. Audience: https://console.cloud.google.com/auth/audience?project=$PROJECT_ID
        User type: External. Publishing status: click "Publish app" so it reads "In production".
        Do NOT leave it in Testing: Testing refresh tokens expire after 7 days.
   3. Data access: https://console.cloud.google.com/auth/scopes?project=$PROJECT_ID
        Add the Calendar, Sheets, Tasks, Drive and Gmail scopes the app requests. Save.
   4. Client: https://console.cloud.google.com/auth/clients/create?project=$PROJECT_ID
        Application type: Web application. Name: "Daylight web".
        Authorized JavaScript origins:
          https://$PROJECT_ID.web.app
          https://$PROJECT_ID.firebaseapp.com
          http://localhost
        Authorized redirect URIs:
          https://$PROJECT_ID.firebaseapp.com/__/auth/handler
          http://localhost:53682/oauth2callback   (scripts/mint-token.ts, H-3)
        Create, then download the JSON. Keep it out of the repo.
   5. When signing in later, accept the "Google hasn't verified this app" warning
      (Advanced → Go to Daylight). It's single-household use.
EOF

if ! $GOOGLE_PROVIDER_DONE; then
  cat <<EOF

C. Auth Google provider (if you didn't re-run with the client ID/secret)
   https://console.firebase.google.com/project/$PROJECT_ID/authentication/providers
     Get started → Google → Enable → Web SDK configuration: paste the client ID and secret from B.4 → Save.
EOF
fi

echo
if $DRY_RUN; then echo "Dry run: nothing was changed."; else echo "Done. Finish the console steps above."; fi
