# Release notes — Preservation Register 1.1.0

Date: 28 November 2026  
Webapp slot: 56 of 59  
App version: 1.1.0 · Worker version: 1.1.0

## What changed

The former static table has become a responsive webapp while retaining https://bucklerfamily.estate/preservation/.

The front end adds dashboard totals, search, custodian type/status/reply filters, first-request date range filters, sorting, and an accessible institution detail modal. The modal shows the first-request date and source email, other notice correspondence, scope qualifications, and the full reply/fee chronology retained in the register. Email transcripts are loaded through the Worker only when the central catalogue marks them public-safe.

The app selector reads the central /areas.json navigation registry. The Preservation Register remains slot 56 in the 59-slot sequence.

## App-owned database

- The hand-maintained register is public/register.json.
- The app-owned cached database is public/_db/view.json.
- scripts/refresh_db.py pulls the central email index and only the email-part files referenced by this register. It joins email message IDs to EV record IDs and stores canonical catalogue URLs, source part/revision, transcript status, redaction counts, attachment counts and index freshness.
- A scheduled GitHub Actions job refreshes the cache daily at 05:17 UTC. It commits only the derived view. It cannot modify manual custodian statuses or reply histories.
- The Worker serves /preservation/api/register, /preservation/api/email/EV-… and /preservation/api/health. Central email transcript reads are edge-cached, with stale-cache fallback on upstream failure.
- The initial snapshot includes metadata for 76 linked central email records. Public-safe transcript bodies are read on demand and are also materialised by the scheduled refresh. EV-2054 (Loosemores, 26 May) remains marked pending until the companion email-data record is merged into central main.

## First-request corrections

- Cadw — 17 May 2026 (EV-1047; preservation consideration, not proof of an accepted hold).
- Loosemores — 26 May 2026 (EV-2054; companion email-data PR pending).
- HM Land Registry — 3 June 2026 (EV-1094).
- South Wales Police — 7 June 2026 (EV-1104).
- Wales Office — 29 August 2026 (EV-1367).
- Heneb — 28 September 2026 (EV-1516; first directly evidenced indexed recipient notice).

A separate 7 June BP corporate / BP Properties row is added for EV-1105; it is not conflated with the 28 September BP plc archive notice or 16 October BP Legal. The alleged 15 May BP notice remains unverified.

## Validation

- Unit tests cover reference parsing, central record selection, first-request joins, public-safe transcript restrictions, non-mutation of manual register data, pending companion records and slot navigation.
- GitHub Actions checks JSON, Python unit tests and JavaScript syntax.
- No emails were sent; no Gmail or HubSpot records were modified; no paid services or new infrastructure were added.

## Release status

This is a draft pull request. It has not been merged or deployed. The current Cloudflare Worker route remains unchanged; deployment is required before the new API is live.
