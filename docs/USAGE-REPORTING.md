# Anonymous usage reporting

The ERP can tell the product owner, once a day, **how much it is used**: never by whom, never about what. It is **off** unless
`USAGE_REPORT_URL` is set in the hosting settings (https; an `http` address works only for a server on the same machine, for testing).

## What leaves (once a day, for each finished day, UTC)

| | |
|---|---|
| The installation | a random install id (made on the first report), the release it runs, and that it is the ERP |
| Use | per person (a **code**, below) and module: calls (pages opened + things changed) and active minutes |
| Accounts | how many accounts that can sign in exist, and how many were made that day |
| Sign-ins | successful and failed sign-ins that day |
| Work done | counts only: enquiries created, quotations created, customers added, payments recorded, stock records made, jobs created |

A person's **code** is a keyed hash of their id (key: `BETTER_AUTH_SECRET`, or `AUTH_SECRET`): it lets the owner count *people*, but it
cannot be turned back into a person and means nothing in another installation.

## What never leaves

Names, emails, phone numbers, IP addresses, customer or supplier names, amounts, page addresses with ids or query strings, anything a
person typed, files, database contents. The owner's server accepts **only** the fields above and refuses a report with any other field.

## How it works

- `lib/usage/rules.ts` the rules, `collect.ts` counting, `report.ts` the daily send. `components/usage-beat.tsx` (in the page frame) tells
  the server a page was opened, and once a minute that it is in use (visible and touched in the last minute).
- "Things changed" are not counted live: the daily report reads them from the existing Activity log, and the work-done counts from the
  records' own dates. No existing screen or action was changed.
- Errors and slow calls are not measured by the ERP: they are sent as 0.
- The daily job is `/api/cron/usage-report` (vercel.json, 00:30 UTC). It sends the days not yet sent (at most 14), then deletes counts
  older than 45 days. A failed send is tried again the next day.

## Turning it on

1. Run `npm run db:push` once (with the direct database string) to create `usage_daily` and `usage_state`.
2. In Vercel > Settings > Environment Variables set `USAGE_REPORT_URL` to the owner's address, and make sure `CRON_SECRET` and
   `BETTER_AUTH_SECRET` are set. Redeploy.
3. The first report is sent the next morning (00:30 UTC) and registers the ERP with the owner, who then sees it under Installs.
