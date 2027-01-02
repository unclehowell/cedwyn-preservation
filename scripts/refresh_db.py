#!/usr/bin/env python3
"""Build the Preservation Register's own read-model cache from its hand-maintained
register plus the public email records in the Cedwyn central catalogue.

The manual register is never rewritten. Only public-safe email metadata/transcripts
are copied into public/_db/view.json. The cache is deterministic apart from timestamps.
"""
from __future__ import annotations
import argparse
import datetime as dt
import json
import pathlib
import re
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
CENTRAL = "https://raw.githubusercontent.com/unclehowell/bucklerfamily-estate/main/data/core/records/emails"
AREAS_URL = "https://bucklerfamily.estate/areas.json"
THEMES_URL = "https://raw.githubusercontent.com/unclehowell/bucklerfamily-estate/main/themes.json"
USER_AGENT = "Cedwyn-Preservation-Register/1.1 (+https://bucklerfamily.estate/preservation/)"
MESSAGE_RE = re.compile(r"(?:Gmail Sent\s+)?([0-9a-f]{16,32})", re.I)
REPLY_RE = re.compile(r"/reference/([0-9a-f]{16,32})(?:[/?#]|$)", re.I)


def utc_now():
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def fetch_json(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        if response.status != 200:
            raise RuntimeError("HTTP %s for %s" % (response.status, url))
        return json.loads(response.read().decode("utf-8"))


def parse_gmail_reference(value):
    if not value:
        return None
    match = MESSAGE_RE.search(str(value))
    return match.group(1).lower() if match else None


def parse_reply_reference(value):
    if not value:
        return None
    match = REPLY_RE.search(str(value))
    return match.group(1).lower() if match else None


def make_index_maps(index_doc):
    by_message, by_record = {}, {}
    for row in index_doc.get("records", []):
        if not isinstance(row, list) or len(row) < 11:
            continue
        record_id = row[0]
        message_id = str(row[10] or "").lower().removeprefix("gm-")
        if record_id:
            by_record[record_id] = row
        if message_id:
            by_message[message_id] = row
    return by_message, by_record


def collect_references(register, by_message, by_record):
    message_ids, record_ids = set(), set()

    def add_item(item):
        if not isinstance(item, dict):
            return
        msg = str(item.get("message_id") or "").lower().removeprefix("gm-")
        if msg:
            message_ids.add(msg)
        rid = item.get("email_record_id") or item.get("record_id")
        if rid:
            record_ids.add(rid)

    for entry in register.get("entries", []):
        msg = parse_gmail_reference(entry.get("reference"))
        if msg:
            message_ids.add(msg)
        add_item(entry.get("first_request"))
        for item in entry.get("follow_ups", []) or []:
            add_item(item)
        reply = entry.get("reply") or {}
        for key in ("rejections", "fees"):
            for item in reply.get(key, []) or []:
                msg = parse_reply_reference(item.get("reply"))
                if msg:
                    message_ids.add(msg)
                add_item(item)
        for key in ("acknowledgements", "assurances"):
            for item in reply.get(key, []) or []:
                add_item(item)
        add_item(entry.get("access_request"))
    rows = {}
    for msg in message_ids:
        if msg in by_message:
            rows[by_message[msg][0]] = by_message[msg]
    for rid in record_ids:
        if rid in by_record:
            rows[rid] = by_record[rid]
    return rows, message_ids, record_ids


def safe_email_record(record, source_part=None):
    email = record.get("email") or {}
    public = record.get("public") is True
    transcript_public = bool(email.get("transcript_public"))
    headers_only = bool(email.get("headers_only"))
    can_show_body = public and transcript_public and not headers_only
    rid = record.get("id")
    return {
        "id": rid,
        "title": record.get("title"),
        "date": (record.get("date") or {}).get("display"),
        "date_sort": (record.get("date") or {}).get("sort"),
        "direction": email.get("direction"),
        "datetime": email.get("datetime"),
        "institutions": [x.get("name") for x in email.get("institutions", []) if isinstance(x, dict) and x.get("name")],
        "subject": email.get("subject"),
        "transcript_status": record.get("transcript_status") or ("public transcript" if can_show_body else "metadata only"),
        "transcript": record.get("transcript") if can_show_body else None,
        "redactions": int(email.get("redactions") or 0),
        "attachments_count": int(email.get("attachments") or 0),
        "headers_only": headers_only,
        "transcript_public": can_show_body,
        "catalogue_url": "https://bucklerfamily.estate/catalogue/?id=" + str(rid) if rid else None,
        "source": "unclehowell/bucklerfamily-estate data/core/records/emails",
        "source_record_updated": record.get("updated"),
        "source_record_revision": record.get("rev"),
        "source_part": source_part,
    }


def nav_from_sources(areas_doc=None, themes_doc=None):
    items = areas_doc.get("nav", []) if isinstance(areas_doc, dict) else []
    items = sorted(items, key=lambda x: int(x.get("slot") or 999)) if items else []
    current = next((x for x in items if x.get("path") == "/preservation/" or x.get("id") == "preservation"), None)
    if current:
        slot = int(current.get("slot") or 56)
        total = len(items) if len(items) >= 59 else 59
        prev_item = next((x for x in items if int(x.get("slot") or -1) == (slot - 1 if slot > 1 else total)), None)
        next_item = next((x for x in items if int(x.get("slot") or -1) == (slot + 1 if slot < total else 1)), None)
        return {"slot": slot, "total": total, "label": "%s of %s" % (slot, total),
                "previous": {"title": prev_item.get("title"), "path": prev_item.get("path")} if prev_item else None,
                "next": {"title": next_item.get("title"), "path": next_item.get("path")} if next_item else None,
                "source": "central areas.json"}
    themes = themes_doc.get("themes", []) if isinstance(themes_doc, dict) else []
    app = next((x for x in themes if x.get("id") == "preservation"), None)
    if app and app.get("slot"):
        slot = int(app["slot"])
        return {"slot": slot, "total": 59, "label": "%s of 59" % slot, "previous": None, "next": None,
                "source": "central themes.json fallback"}
    return {"slot": None, "total": 59, "label": "Webapp navigation", "previous": None, "next": None,
            "source": "navigation unavailable"}


def build_view(register, index_doc, part_docs, areas_doc=None, themes_doc=None, generated_at=None):
    by_message, by_record = make_index_maps(index_doc)
    needed_rows, message_ids, record_ids = collect_references(register, by_message, by_record)
    central_records = {}
    for part_doc in part_docs.values():
        for rec in part_doc.get("records", []):
            if rec.get("id") in needed_rows:
                central_records[rec["id"]] = rec

    emails = {}
    message_to_record = {}
    for rid, row in needed_rows.items():
        rec = central_records.get(rid)
        if rec:
            safe = safe_email_record(rec, int(row[8]) if len(row) > 8 and row[8] is not None else None)
        else:
            # An expected record can be in a companion data PR not yet merged.
            safe = {
                "id": rid, "title": None, "date": str(row[1])[:10], "date_sort": str(row[1])[:10],
                "direction": "sent" if row[2] == "s" else "received", "datetime": row[1],
                "institutions": row[3] if isinstance(row[3], list) else [], "subject": row[5],
                "transcript_status": "central record not yet present in main catalogue",
                "transcript": None, "redactions": int(row[12] or 0) if len(row) > 12 else 0,
                "attachments_count": int(row[13] or 0) if len(row) > 13 else 0,
                "headers_only": False, "transcript_public": False,
                "catalogue_url": "https://bucklerfamily.estate/catalogue/?id=" + str(rid),
                "source": "central email index; full record pending",
                "source_record_updated": None, "source_record_revision": None,
                "source_part": int(row[8]) if len(row) > 8 and row[8] is not None else None,
            }
        emails[rid] = safe
        message_id = str(row[10] or "").lower().removeprefix("gm-")
        if message_id:
            message_to_record[message_id] = rid
    # Preserve explicit links for records in companion PRs not yet present on central main.
    def ensure_placeholder(entry, item, kind, direction="sent"):
        if not isinstance(item, dict):
            return
        rid = item.get("email_record_id") or item.get("record_id")
        if not rid or rid in emails:
            return
        date_value = item.get("date") or item.get("submitted_at")
        msg = str(item.get("message_id") or "").lower().removeprefix("gm-")
        emails[rid] = {
            "id": rid, "title": None, "date": date_value, "date_sort": date_value,
            "direction": direction, "datetime": date_value, "institutions": [entry.get("institution")],
            "subject": item.get("subject") or kind, "transcript_status": "central record pending companion email archive update",
            "transcript": None, "redactions": 0, "attachments_count": 0, "headers_only": False,
            "transcript_public": False, "catalogue_url": "https://bucklerfamily.estate/catalogue/?id=" + str(rid),
            "source": "pending central email archive record", "source_record_updated": None,
            "source_record_revision": None, "source_part": None, "source_message_id": msg or None,
        }
        if msg:
            message_to_record[msg] = rid

    for entry in register.get("entries", []):
        ensure_placeholder(entry, entry.get("first_request"), "Preservation request")
        for item in entry.get("follow_ups", []) or []:
            ensure_placeholder(entry, item, "Preservation follow-up")
        reply = entry.get("reply") or {}
        for item in reply.get("acknowledgements", []) or []:
            ensure_placeholder(entry, item, "Acknowledgement", "received")
        for item in reply.get("assurances", []) or []:
            ensure_placeholder(entry, item, "General assurance", "received")
        ensure_placeholder(entry, entry.get("access_request"), "Access request")

    entries = []
    for source in register.get("entries", []):
        entry = json.loads(json.dumps(source))
        first = entry.get("first_request") or {}
        if first:
            first_rid = first.get("email_record_id")
            first_msg = str(first.get("message_id") or "").lower().removeprefix("gm-")
            first["record_id"] = first_rid or message_to_record.get(first_msg)
            first["message_id"] = first_msg or None
            first["email"] = emails.get(first.get("record_id"))
            first["catalogue_url"] = (first["email"] or {}).get("catalogue_url")
            entry["first_request"] = first
        notice_msg = parse_gmail_reference(entry.get("reference"))
        notice_rid = message_to_record.get(notice_msg or "")
        if notice_rid is None and notice_msg:
            notice_rid = next((rid for rid, row in needed_rows.items()
                               if str(row[10] or "").lower().removeprefix("gm-") == notice_msg), None)
        entry["notice_email_record_id"] = notice_rid
        entry["notice_email"] = emails.get(notice_rid) if notice_rid else None
        linked_replies = []
        reply = entry.get("reply") or {}
        for key in ("rejections", "fees"):
            for item in reply.get(key, []) or []:
                item_copy = json.loads(json.dumps(item))
                msg = parse_reply_reference(item.get("reply"))
                rid = message_to_record.get(msg or "")
                item_copy["email_record_id"] = rid
                item_copy["catalogue_url"] = emails.get(rid, {}).get("catalogue_url") if rid else None
                if rid:
                    item_copy["email"] = emails.get(rid)
                linked_replies.append(item_copy)
        entry["reply_timeline"] = sorted(linked_replies, key=lambda x: (x.get("date") or "", x.get("kind") or ""))

        def link_items(items):
            linked = []
            for item in items or []:
                item_copy = json.loads(json.dumps(item))
                msg = str(item_copy.get("message_id") or "").lower().removeprefix("gm-")
                rid = item_copy.get("email_record_id") or item_copy.get("record_id") or message_to_record.get(msg)
                item_copy["email_record_id"] = rid
                item_copy["message_id"] = msg or None
                item_copy["catalogue_url"] = emails.get(rid, {}).get("catalogue_url") if rid else None
                item_copy["email"] = emails.get(rid) if rid else None
                linked.append(item_copy)
            return sorted(linked, key=lambda x: (x.get("date") or x.get("submitted_at") or "", x.get("kind") or ""))

        entry["follow_up_timeline"] = link_items(entry.get("follow_ups", []))
        entry["acknowledgement_timeline"] = link_items(reply.get("acknowledgements", []))
        entry["assurance_timeline"] = link_items(reply.get("assurances", []))
        access = entry.get("access_request")
        if isinstance(access, dict):
            access = json.loads(json.dumps(access))
            access_msg = str(access.get("message_id") or "").lower().removeprefix("gm-")
            access_rid = access.get("email_record_id") or message_to_record.get(access_msg)
            access["email_record_id"] = access_rid
            access["message_id"] = access_msg or None
            access["catalogue_url"] = emails.get(access_rid, {}).get("catalogue_url") if access_rid else None
            access["email"] = emails.get(access_rid) if access_rid else None
            entry["access_request"] = access
        entry["email_references"] = sorted({x for x in (
            (entry.get("first_request") or {}).get("record_id"),
            entry.get("notice_email_record_id"),
            *[i.get("email_record_id") for i in entry["follow_up_timeline"]],
            *[i.get("email_record_id") for i in entry["acknowledgement_timeline"]],
            *[i.get("email_record_id") for i in entry["assurance_timeline"]],
            (entry.get("access_request") or {}).get("email_record_id"),
            *[i.get("email_record_id") for i in entry["reply_timeline"]],
        ) if x})
        entries.append(entry)

    reply_count = sum(len(x.get("reply_timeline", [])) + len(x.get("acknowledgement_timeline", [])) + len(x.get("assurance_timeline", [])) for x in entries)
    sent_count = sum(1 for x in entries if x.get("status") == "sent")
    draft_count = sum(1 for x in entries if str(x.get("status") or "").startswith("drafted"))
    held_count = sum(1 for x in entries if x.get("hold_confirmed") is True)
    no_reply_count = sum(1 for x in entries if (x.get("reply") or {}).get("outcome") == "no reply yet")
    preservation_no_reply_count = sum(1 for x in entries if ((x.get("preservation_reply") or {}).get("outcome") or (x.get("reply") or {}).get("outcome")) == "no reply yet")
    preservation_ack_count = sum(1 for x in entries if (x.get("preservation_reply") or {}).get("outcome") == "acknowledgement only")
    preservation_assurance_count = sum(1 for x in entries if (x.get("preservation_reply") or {}).get("outcome") == "general assurance only")
    follow_up_count = sum(len(x.get("follow_up_timeline", [])) for x in entries)
    acknowledgement_count = sum(len(x.get("acknowledgement_timeline", [])) for x in entries)
    assurance_count = sum(len(x.get("assurance_timeline", [])) for x in entries)
    access_request_count = sum(1 for x in entries if x.get("access_request"))
    fee_count = sum(1 for x in entries for f in ((x.get("reply") or {}).get("fees") or []))
    generated_at = generated_at or utc_now()
    return {
        "schema": "cedwyn-preservation-db/1.0",
        "generated_at": generated_at,
        "title": register.get("title"),
        "subject": register.get("subject"),
        "method": register.get("method"),
        "audit": register.get("audit") or {},
        "nav": nav_from_sources(areas_doc, themes_doc),
        "source": {
            "repository": "unclehowell/bucklerfamily-estate",
            "branch": "main",
            "register_updated": register.get("updated"),
            "index_path": "data/core/records/emails/index.json",
            "index_updated": index_doc.get("updated"),
            "index_count": index_doc.get("count"),
            "index_parts": index_doc.get("parts"),
            "index_url": CENTRAL + "/index.json",
            "cache_policy": "Only email records referenced by this register are copied; public-safe transcripts only.",
        },
        "counts": {
            "institutions": len(entries), "sent": sent_count, "drafted": draft_count,
            "held": held_count, "reply_items": reply_count, "no_reply": no_reply_count,
            "preservation_no_reply": preservation_no_reply_count,
            "preservation_acknowledgements": preservation_ack_count,
            "preservation_general_assurances": preservation_assurance_count,
            "follow_up_items": follow_up_count, "acknowledgement_items": acknowledgement_count,
            "assurance_items": assurance_count, "access_request_items": access_request_count,
            "fees": fee_count, "cached_emails": len(emails),
            "public_transcripts": sum(1 for x in emails.values() if x.get("transcript_public")),
        },
        "entries": entries,
        "emails": sorted(emails.values(), key=lambda x: (x.get("date_sort") or "", x["id"])),
        "email_lookup": {k: v for k, v in message_to_record.items()},
    }


def refresh(register_path, output_path):
    register = json.loads(pathlib.Path(register_path).read_text(encoding="utf-8"))
    index_doc = fetch_json(CENTRAL + "/index.json")
    by_message, by_record = make_index_maps(index_doc)
    needed_rows, _, _ = collect_references(register, by_message, by_record)
    parts = sorted({int(row[8]) for row in needed_rows.values() if len(row) > 8 and row[8] is not None})
    part_docs = {}
    for part in parts:
        name = "emails-%02d.json" % part
        part_docs[part] = fetch_json(CENTRAL + "/" + name)
    try:
        areas_doc = fetch_json(AREAS_URL)
    except Exception:
        areas_doc = None
    try:
        themes_doc = fetch_json(THEMES_URL)
    except Exception:
        themes_doc = None
    view = build_view(register, index_doc, part_docs, areas_doc, themes_doc)
    target = pathlib.Path(output_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    unchanged = False
    if target.exists():
        try:
            previous = json.loads(target.read_text(encoding="utf-8"))
            old_compare = dict(previous); new_compare = dict(view)
            old_compare.pop("generated_at", None); new_compare.pop("generated_at", None)
            if old_compare == new_compare:
                view["generated_at"] = previous.get("generated_at") or view["generated_at"]
                unchanged = True
        except (OSError, ValueError):
            unchanged = False
    if not unchanged:
        temp = target.with_suffix(target.suffix + ".tmp")
        temp.write_text(json.dumps(view, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        temp.replace(target)
    print(json.dumps({"output": str(target), "entries": view["counts"]["institutions"],
                      "cached_emails": view["counts"]["cached_emails"],
                      "public_transcripts": view["counts"]["public_transcripts"],
                      "index_updated": view["source"]["index_updated"],
                      "generated_at": view["generated_at"], "changed": not unchanged}, ensure_ascii=False))
    return view


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--register", default=str(ROOT / "public/register.json"))
    parser.add_argument("--output", default=str(ROOT / "public/_db/view.json"))
    args = parser.parse_args()
    try:
        refresh(args.register, args.output)
    except (OSError, ValueError, urllib.error.URLError, RuntimeError) as exc:
        print("preservation cache refresh failed; existing cache left untouched: %s" % exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
