# Changelog

## 1.4.1 — 2027-01-02

- Reconciled 62 custodians: 54 sent notices, 8 draft-only, 0 full named holds and 2 partial holds.
- Corrected VOA and Historic England from draft-only to sent using 10 Dec evidence; added HSE, Dŵr Cymru, Ordnance Survey, BGS, Cardiff Central Library, St Dochdwy's / Penarth Ministry Area, National Library of Scotland and MHCLG.
- Added separate preservation follow-up, acknowledgement, general-assurance and FOISA/FOIA/EIR access-request timelines. Automatic acknowledgements and general assurances do not count as holds; follow-ups do not reset statutory clocks.
- Added NLS FOISA deadline 26 Jan 2027 and MHCLG FOIA/EIR deadline 25 Jan 2027; both preservation confirmations requested by 6 Jan 2027.
- Preserved BGS's general assurance as note-only, Cardiff Central Library's auto-acknowledgement as receipt only, and St Dochdwy's 30 Nov request / 30 Dec follow-up as pending companion catalogue links.
- Source-change/PR, scheduled and manual refresh now regenerate status.json, slice-manifest.json and view.json together.


## 1.4.0 — 2026-12-27

- Partial holds (2) shown as their own headline and category instead of hidden inside other categories: Vale of Glamorgan Council (previous/historic requests only, 16 Dec 2026; wider scope/named officer unconfirmed) and Government Legal Department (Mountjoy BV21111179/1,/2 preserved for the time being; retention after correspondence unconfirmed). Full holds remain 0; headline renamed "Full holds" so 0 is not read as "nothing preserved at all".
- Custodians badge renamed "Custodians listed" and now states the 54 list is known incomplete: identification-only candidates have not been asked and have not agreed, so are not counted.
- Categories reconcile to 54: Full 0, Partial 2, Note-only 3, Refused 9, Not held/destroyed 11, Answered 7, Fee quoted 1, No reply 11, Draft only 10. As of 27 Dec 2026.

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
