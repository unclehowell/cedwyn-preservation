# Changelog

## 1.3.0 — 2026-12-18

- Dashboard shows all preservation response categories reconciling to 54 custodians: Accepted — named hold 0; Note-only/general assurance 3 (NLW 1974 HTV clips case-file note only, Glamorgan designation, ADS general position — none accepted); Refused/will not confirm 9; Not held/destroyed 12; Answered, no hold stated 7; Fee quoted 1 (ITV, no agreement); No reply 12; Draft only 10. As-of date visible.
- Mobile portrait: gauges fill the full viewport height, not crammed in the top half.

## 1.1.0 — 2026-11-28

### Added
- Responsive Preservation Register webapp UI on the existing /preservation/ route.
- Slot selector showing the registered 56 of 59 position from the central navigation registry.
- App-owned public/_db/view.json read-model and Worker API endpoints for register data, linked emails and health.
- Central email catalogue refresh script and daily GitHub Actions cache-refresh workflow.
- Custodian detail modal with public-safe email transcript loading, catalogue URLs and reply/fee chronology.
- Filters for custodian type, request status, reply outcome and first-request date range; search and sorting.

### Changed
- Split the manual register source (public/register.json) from the derived app cache. Refreshes cannot alter hand-maintained status/reply data.
- First-request dates reconciled for Cadw, Loosemores, HM Land Registry, South Wales Police, Wales Office and Heneb.
- Added a distinct 7 June BP corporate / BP Properties entry, separate from the BP plc archive and BP Legal.
- Worker 1.1.0 serves the app-owned database API and on-demand public-safe central email records, with edge-cache and stale fallback.

### Safety and integrity
- The refresh imports only central email records linked by this register, not the full catalogue.
- Restricted originals, headers-only transcripts and attachments are not exposed.
- Failed upstream refreshes preserve the prior database snapshot.
- No email was sent and no Gmail/HubSpot data was changed by this release.
