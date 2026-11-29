# Security

Daylight is experimental. Security fixes target the current development version;
there is no maintained release series yet.

Do not post exploitable vulnerabilities, household data, tokens, or credentials in
public issues. Use the repository's Security tab and private vulnerability reporting
when it is enabled. If unavailable, ask a maintainer for a private reporting channel
without disclosing exploit details. A private reporting channel must be configured
before public launch.

Each operator is responsible for their Firebase rules, Google permissions, devices,
credentials, updates, and backups. Browser Firebase configuration is public metadata;
authorization must be enforced by backend rules and Functions.

The demo PIN and emulator credentials are public synthetic fixtures. Do not use them
for a real household. Revoke or rotate real credentials after suspected exposure;
deleting a file or making a repository private does not revoke a credential.
