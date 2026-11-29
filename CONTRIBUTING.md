# Contributing

Start with a focused bug report or proposal explaining the household use case.
For larger changes, discuss the approach before implementation. Keep pull requests
small and explain the behavior change and how you verified it.

Use synthetic fixtures only. Never include household calendars, addresses, photos,
account identifiers, OAuth tokens, or cloud credentials in code, issues, or logs.
See SECURITY.md for vulnerability reports.

Run the checks in README.md. Add meaningful tests for behavior changes. Changes to
authorization or write-back behavior need emulator coverage; board changes must
preserve Chrome 111 compatibility and pass the browser suite.

Only Functions and local administration scripts call Google APIs. The board reads
Firestore and never holds Google tokens. KIDA is optional and must not become a
requirement for the local demo. Address Sheets rows by their ID columns.

Use clear, respectful communication. Maintainers choose project scope and may
decline changes. There is no guaranteed response time or support commitment.

Submit only work you have the right to contribute under Apache-2.0, and preserve
third-party copyright notices and license obligations.
