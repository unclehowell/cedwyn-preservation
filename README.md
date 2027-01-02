# Preservation Register — webapp 56 of 59

The Preservation Register is the public, evidence-linked register for notices asking custodians to preserve records relating to Great House Farm / Tŷ Mawr, Llandough-juxta-Penarth, and the associated Llandough and Leckwith records landscape.

Production route: https://bucklerfamily.estate/preservation/  
App version: 1.1.0 · Worker version: 1.1.0  
Slot: 56 of 59, resolved from the central webapp navigation registry.

## Architecture

This app follows the Cedwyn per-webapp database pattern:

- `public/register.json` is the **hand-maintained operational register**. It owns custodian identity, first-request evidence, channel, sent/draft/held status, FOI/EIR/FOISA coverage, separate access-request clocks, preservation follow-ups, acknowledgements, general assurances, response outcomes, fees and scope notes.
- `public/_db/view.json` is this webapp's **own cached read-model database**. It combines the manual register with only the central catalogue email records linked to its entries. It is derived and should not be hand-edited.
- `scripts/refresh_db.py` reads the central Cedwyn email index and only the email parts needed by this register. It joins by message ID and catalogue record ID, attaches canonical catalogue links, copies only public-safe transcripts, and records source freshness/revision metadata.
- The refresh never writes to `public/register.json`. Manual custodian status, reply notes, first-request qualifications and the response chronology cannot be overwritten by a central catalogue sync.
- The cache is rebuilt atomically. A failed network fetch leaves the prior cache untouched. A companion email record not yet present on central `main` remains an explicit pending link rather than being dropped.
- `worker/bfe-preservation.js` serves the app and its API. The Worker provides `/preservation/api/register`, `/preservation/api/email/EV-…` and `/preservation/api/health`. It caches central email reads at the edge and falls back to the last cached response on a temporary upstream failure.
- The browser also exposes `public/register.json` and `public/_db/view.json` as separate machine-readable sources.

No full copy of the central catalogue is made. The app stores only linked message metadata and safe transcript content. Restricted originals, private sender details and attachments are not returned by the Worker.

## Refreshing the cache

Run locally:

```sh
python scripts/refresh_db.py
```

The GitHub Actions workflow regenerates the derived status and email slices on relevant pushes and pull requests, and refreshes them daily at 05:17 UTC (or manually via workflow dispatch). On a PR, generated outputs are committed only to that PR branch; main is not changed until merge. The job regenerates and commits only derived outputs: `public/status.json`, `public/_db/slice-manifest.json` and `public/_db/view.json`; it never alters the hand-maintained register.

## Front-end

The responsive GUI includes:

- dashboard totals for institutions, sent notices, draft-only entries, held status, reply records and no-reply status;
- filters for custodian type, request status, reply outcome and first-request date range;
- text search and first-request date/name sorting;
- a custodian detail modal showing first-request evidence, current notice email, status, channel, FOI/EIR coverage, scope notes and the reply/fee chronology; the generated read model additionally carries separate follow-up, acknowledgement, assurance and access-request timelines for downstream use (not yet rendered as separate UI panels);
- public-safe email transcripts loaded from the central catalogue through the Worker API;
- the standard 59-slot webapp selector, resolved from `/areas.json`, with a `56 of 59` fallback from the registered app slot.

The app preserves the existing `/preservation/` URL and current shared header/theme integration.

## First-request reconciliation

The 28 November 2026 register revision corrected these earlier requests after checking sent email evidence:

| Custodian | First date | Central record |
|---|---:|---|
| Cadw | 17 May 2026 | EV-1047 |
| Loosemores | 26 May 2026 | EV-2054 (companion email-data PR pending) |
| HM Land Registry | 3 June 2026 | EV-1094 |
| South Wales Police | 7 June 2026 | EV-1104 |
| Wales Office | 29 August 2026 | EV-1367 |
| Heneb | 28 September 2026 | EV-1516 |

The 7 June BP corporate / BP Properties request (EV-1105) has its own custodian row. It is not conflated with the 28 September BP plc archive notice or the 16 October BP Legal request. The 15 May BP notice mentioned in EV-1105 remains unverified because the original message was not located. Heneb's first directly indexed recipient notice is EV-1516; the earlier 29 May register cross-reference to EV-1071 is not treated as verified.

A request does not prove that the custodian accepted or applied a hold. Eight draft-only institutions remain drafts. Replies and fee quotes are retained as response history, not treated as preservation requests.

## Development and checks

```sh
python -m unittest discover -s tests -v
node --check public/app.js
node --check worker/bfe-preservation.js
python scripts/build_status.py
python scripts/refresh_db.py
python -m json.tool public/register.json >/dev/null
python -m json.tool public/status.json >/dev/null
python -m json.tool public/_db/slice-manifest.json >/dev/null
python -m json.tool public/_db/view.json >/dev/null
```

See [CHANGELOG.md](CHANGELOG.md) and [RELEASE_NOTES-1.1.0.md](RELEASE_NOTES-1.1.0.md).

© Williams–Buckler family. All rights reserved. Licence terms apply. See the site's licence page.

 
## Reconciliation update — 2 January 2027

The register now contains **62 custodians**: 54 sent preservation notices, 8 draft-only, 0 full named holds and 2 partial holds. A request, follow-up, automatic acknowledgement or general institutional assurance is not counted as an accepted hold.

New verified custodians include HSE, Dŵr Cymru, Ordnance Survey, British Geological Survey, Cardiff Central Library, Penarth Ministry Area / St Dochdwy's Church, the National Library of Scotland and the Ministry of Housing, Communities and Local Government. VOA and Historic England were corrected from draft-only to sent after their 10 December notices were found.

Two combined preservation/access submissions are recorded separately: National Library of Scotland under FOISA (response due 26 January 2027) and MHCLG under FOIA/EIR (response due 25 January 2027). Both requested preservation confirmation by 6 January 2027. Chasing does not reset either statutory clock.

BGS's 11 December reply is a general assurance only, not a named hold. Cardiff Central Library's 24 December auto-acknowledgement is receipt only. The 30 November St Dochdwy's request and 30 December follow-up remain linked to companion catalogue PR #865 and may appear as explicit pending references until that PR merges. No physical inspection is inferred from these preservation notices.
