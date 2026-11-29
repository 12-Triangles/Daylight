# Privacy and data flow

Self-hosted means you control your deployment and accounts. It does not mean data
stays on the display: Google stores household data, and Firebase stores a read model,
authentication, and device writes. Functions synchronize those services.

The Google OAuth scopes include Calendar, Sheets, Tasks, full Drive access, and Gmail
modify/send. Review functions/src/google/oauth.ts before connecting an account.
Use an account with only the data you intend to expose to this deployment.

KIDA is optional. Enabling it gives its external host access through that provider's
Google connection. Review that provider's processing, permissions, and retention.
KIDA's ownership and approval rules are prompt instructions, not a security boundary.

Paired wall displays can read household information and cache it locally. Treat
physical access to those displays as access to that data. Unpair lost devices, sign
out, and clear browser storage when retiring a display. Review Google account access
and revoke unused OAuth connections.

Back up the Google data you rely on. Removing Firebase alone does not delete Google
records, provider logs, AI-provider records, or existing device caches. Operators
must handle deletion and retention separately for each connected service.

For the photo screensaver, phone uploads go to Firebase Storage. In production,
Daylight sends the image to TinyPNG for optimization and stores the resulting JPEG.
Daylight removes the temporary upload after processing. Only add photos you are
comfortable sharing with that service. The board loads each JPEG through a
download-token URL. Anyone with that URL can fetch the image until it is deleted,
and copies already saved or cached may persist.
