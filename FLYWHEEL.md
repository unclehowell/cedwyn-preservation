# Preservation Register — update cycle (flywheel)

One source of truth: `public/register.json`. Everything else is generated.

Weekly, and whenever a holder replies:
1. Check for new preservation replies, new holders identified, and any
   hold expiring or being withdrawn. Identification-only candidates are
   not counted until asked; only explicit agreement counts as a hold,
   partial scope is recorded as partial, never rounded up.
2. Update `public/register.json` only (status, reply outcome, preservation category,
   access-request scheme/deadline/next avenue, follow-ups, acknowledgements, assurances,
   note and audit date). Keep preservation status separate from replies to other
   access requests. Acknowledgements and general assurances are not accepted holds.
   Follow-ups do not reset statutory clocks. Never hand-edit generated files.
3. Regenerate the status slice: `python3 scripts/build_status.py`
   (writes `public/status.json` + `public/_db/slice-manifest.json` with a
   fingerprint per custodian) and refresh the email slice from the
   central catalogue: `python3 scripts/refresh_db.py`
   (writes `public/_db/view.json`, only records this register cites, including
   follow-up, acknowledgement, assurance and access-request links).
4. Publish in the one single approval bundle: main address and the
   github.io mirror together, same version.
5. Verify both rendered pages show the new as-of date and counts summing
   to the custodian total before calling anything live. If served data
   is more than 14 days behind the register, treat it as a broken
   deployment and lodge it on the repo issue, do not just push again.

Fallback: https://unclehowell.github.io/cedwyn-preservation/public/
The mirror serves the same page and `status.json` relatively, shows a
"Fallback copy" banner, and the page keeps the last good copy on the
visitor's device. A down main address cannot redirect anyone, so the
mirror address must stay linked from places that remain up.
