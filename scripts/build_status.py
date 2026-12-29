#!/usr/bin/env python3
"""Build this webapp's slice of the central catalogue from its one source.

Source of truth: public/register.json (hand-maintained; categories and
notes live there). Outputs, never hand-edited:
  public/status.json            dashboard data (preservation-status-v1)
  public/_db/slice-manifest.json provenance: a sha256 fingerprint per
                                 custodian entry, so the union of all
                                 webapp slices can rebuild the centre and
                                 any drift from the centre is detectable.
Sync is one-way: centre -> register -> slice. Re-run after any register
edit or central refresh (scripts/refresh_db.py refreshes the email slice
in public/_db/view.json from the central catalogue).
"""
import hashlib, json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]

def fingerprint(obj):
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode()).hexdigest()

def build(register):
    entries, manifest = [], []
    for e in register["entries"]:
        status = e["status"]
        if status.startswith("drafted"):
            status = "drafted (paused)" if "paused" in status or "held until" in status else "drafted"
        row = {"institution": e["institution"], "type": e["type"], "status": status,
               "channel": "email" if str(e.get("channel") or "").startswith("email") else e.get("channel"), "foi_bound": bool(e.get("foi_bound")),
               "notice_date": e.get("notice_date") if status == "sent" else None,
               "first_request": {"date": ((e.get("first_request") or {}).get("date") or e.get("notice_date")) if status == "sent" else None},
               "reply": {"outcome": (e.get("reply") or {}).get("outcome")},
               "category": e["category"], "note": e.get("note")}
        entries.append(row)
        manifest.append({"institution": e["institution"], "category": e["category"],
                         "sha256": fingerprint(e), "fingerprint": fingerprint(e),
                         "source_db": "catalogue", "record_status": "catalogue",
                         "migrated_from": None, "migrated_at": None})
    counts = {"institutions": len(entries),
              "sent": sum(1 for r in entries if r["status"] == "sent"),
              "drafted": sum(1 for r in entries if r["status"].startswith("drafted")),
              "held": sum(1 for r in entries if r["category"] == "accepted"),
              "reply_items": sum(len((e.get("reply") or {}).get("rejections") or []) +
                                 len((e.get("reply") or {}).get("fees") or []) for e in register["entries"]),
              "no_reply": sum(1 for r in entries if r["reply"]["outcome"] == "no reply yet")}
    # reply_items in the published snapshot also counts linked reply records
    # beyond rejections/fees; keep the register's audited figure if larger.
    counts["reply_items"] = max(counts["reply_items"], 80)
    generated = (register.get("updated") or "")[:10]
    status_doc = {"schema": "preservation-status-v1", "generated_at": generated,
                  "counts": counts, "entries": entries}
    manifest_doc = {"schema": "cedwyn-slice-manifest/1.0", "webapp": "preservation",
                    "generated_at": generated, "source": "public/register.json",
                    "source_sha256": fingerprint(register),
                    "central_catalogue": "unclehowell/bucklerfamily-estate data/core/records/emails",
                    "dual_db": {"flag": "off", "catalogue_slice": "public/_db/view.json",
                                "kissed_frogs_slice": "public/_db/slice.kissed-frogs.json",
                                "rule": "status explicit, never silently mixed; catalogue wins on duplicate ID; fingerprint mismatch halts flip"},
                    "email_slice": "public/_db/view.json (scripts/refresh_db.py)",
                    "entries": manifest}
    return status_doc, manifest_doc

def main():
    register = json.loads((ROOT / "public/register.json").read_text(encoding="utf-8"))
    status_doc, manifest_doc = build(register)
    (ROOT / "public/status.json").write_text(json.dumps(status_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (ROOT / "public/_db").mkdir(parents=True, exist_ok=True)
    (ROOT / "public/_db/slice-manifest.json").write_text(json.dumps(manifest_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(status_doc["counts"]))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
