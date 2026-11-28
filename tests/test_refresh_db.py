import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh_db as db


def row(rid, message_id, part=1, public=True):
    return [rid, "2026-06-03T12:00:00Z", "s", ["Test Custodian"], "", "Preservation notice",
            "thread-1", 1 if public else 0, part, 0, "gm-" + message_id, "", 0, 0]


def email_record(rid, message_id, transcript, public=True, headers_only=False):
    return {
        "id": rid, "kind": "email", "title": "Preservation email",
        "date": {"display": "3 June 2026", "sort": "2026-06-03"},
        "email": {
            "message_id": "gm-" + message_id, "direction": "sent",
            "datetime": "2026-06-03T12:00:00Z", "institutions": [{"name": "Test Custodian"}],
            "subject": "Preservation notice", "transcript_public": bool(public),
            "headers_only": bool(headers_only), "redactions": 0, "attachments": 0,
        },
        "transcript": transcript, "transcript_status": "public transcript" if public and not headers_only else "headers only",
        "public": True, "updated": "2026-11-28", "rev": 1,
    }


class RefreshDatabaseTests(unittest.TestCase):
    def setUp(self):
        self.index = {"updated": "2026-11-14T12:00:00Z", "count": 2, "parts": 1, "records": [
            row("EV-1001", "aaaaaaaaaaaaaaaa"),
            row("EV-1002", "bbbbbbbbbbbbbbbb", public=False),
        ]}
        self.register = {
            "title": "Test register", "updated": "2026-11-28",
            "entries": [{
                "institution": "Test Custodian", "type": "public", "notice_date": "2026-06-03",
                "reference": "Gmail Sent aaaaaaaaaaaaaaaa", "status": "sent",
                "first_request": {"email_record_id": "EV-1001", "message_id": "aaaaaaaaaaaaaaaa", "date": "2026-06-03"},
                "reply": {"outcome": "rejected / refused", "rejections": [{
                    "date": "2026-06-04", "kind": "not held", "reason": "No files held",
                    "reply": "https://email.bucklerfamily.estate/reference/bbbbbbbbbbbbbbbb"
                }], "fees": []}
            }]
        }
        self.parts = {1: {"records": [
            email_record("EV-1001", "aaaaaaaaaaaaaaaa", "Please preserve the relevant file."),
            email_record("EV-1002", "bbbbbbbbbbbbbbbb", "Confidential transcript must not surface.", public=False, headers_only=True),
        ]}}

    def test_message_and_reply_references_are_parsed(self):
        self.assertEqual(db.parse_gmail_reference("Gmail Sent aaaaaaaaaaaaaaaa"), "aaaaaaaaaaaaaaaa")
        self.assertEqual(db.parse_reply_reference("https://email.bucklerfamily.estate/reference/bbbbbbbbbbbbbbbb"), "bbbbbbbbbbbbbbbb")
        self.assertIsNone(db.parse_gmail_reference("not a sent message"))

    def test_only_linked_central_records_are_cached(self):
        by_message, by_record = db.make_index_maps(self.index)
        rows, _, _ = db.collect_references(self.register, by_message, by_record)
        self.assertEqual(set(rows), {"EV-1001", "EV-1002"})

    def test_public_transcript_and_reply_link_are_joined(self):
        view = db.build_view(self.register, self.index, self.parts, themes_doc={"themes":[{"id":"preservation","slot":56}]}, generated_at="2026-11-28T00:00:00Z")
        self.assertEqual(view["counts"]["institutions"], 1)
        self.assertEqual(view["counts"]["cached_emails"], 2)
        emails = {x["id"]: x for x in view["emails"]}
        self.assertTrue(emails["EV-1001"]["transcript_public"])
        entry = view["entries"][0]
        self.assertEqual(entry["first_request"]["record_id"], "EV-1001")
        self.assertEqual(entry["first_request"]["email"]["transcript"], "Please preserve the relevant file.")
        self.assertEqual(entry["reply_timeline"][0]["email_record_id"], "EV-1002")
        self.assertEqual(entry["reply_timeline"][0]["catalogue_url"], "https://bucklerfamily.estate/catalogue/?id=EV-1002")

    def test_missing_top_level_public_flag_fails_closed(self):
        part = copy.deepcopy(self.parts)
        del part[1]["records"][0]["public"]
        view = db.build_view(self.register, self.index, part, generated_at="2026-11-28T00:00:00Z")
        email = next(x for x in view["emails"] if x["id"] == "EV-1001")
        self.assertFalse(email["transcript_public"])
        self.assertIsNone(email["transcript"])

    def test_draft_held_until_does_not_count_as_confirmed_hold(self):
        register = copy.deepcopy(self.register)
        register["entries"][0]["status"] = "drafted, in hive review (held until 2026-11-20)"
        view = db.build_view(register, self.index, self.parts, generated_at="2026-11-28T00:00:00Z")
        self.assertEqual(view["counts"]["held"], 0)
        register["entries"][0]["hold_confirmed"] = True
        view = db.build_view(register, self.index, self.parts, generated_at="2026-11-28T00:00:00Z")
        self.assertEqual(view["counts"]["held"], 1)

    def test_restricted_or_headers_only_transcripts_are_never_copied(self):
        view = db.build_view(self.register, self.index, self.parts, generated_at="2026-11-28T00:00:00Z")
        reply = view["entries"][0]["reply_timeline"][0]["email"]
        self.assertIsNone(reply["transcript"])
        self.assertFalse(reply["transcript_public"])
        self.assertTrue(reply["headers_only"])

    def test_refresh_projection_does_not_mutate_hand_maintained_register(self):
        original = copy.deepcopy(self.register)
        by_message, by_record = db.make_index_maps(self.index)
        db.collect_references(self.register, by_message, by_record)
        db.build_view(self.register, self.index, self.parts, generated_at="2026-11-28T00:00:00Z")
        self.assertEqual(self.register, original)
        self.assertEqual(self.register["entries"][0]["status"], "sent")
        self.assertEqual(self.register["entries"][0]["reply"]["rejections"][0]["reason"], "No files held")

    def test_unmerged_companion_record_keeps_an_explicit_pending_link(self):
        register = copy.deepcopy(self.register)
        register["entries"][0]["first_request"] = {
            "email_record_id": "EV-2054", "message_id": "19e66521d6fa2ee9",
            "date": "2026-05-26", "verified": True
        }
        view = db.build_view(register, self.index, {}, generated_at="2026-11-28T00:00:00Z")
        first = view["entries"][0]["first_request"]
        self.assertEqual(first["record_id"], "EV-2054")
        self.assertIsNotNone(first["email"])
        self.assertFalse(first["email"]["transcript_public"])
        self.assertIn("pending", first["email"]["transcript_status"])

    def test_webapp_position_comes_from_registry_when_available(self):
        nav = db.nav_from_sources({"nav":[{"id":"previous","title":"Before","slot":55,"path":"/before/"},{"id":"preservation","title":"Preservation Register","slot":56,"path":"/preservation/"},{"id":"next","title":"After","slot":57,"path":"/after/"}]})
        self.assertEqual(nav["label"], "56 of 59")
        self.assertEqual(nav["previous"]["path"], "/before/")
        self.assertEqual(nav["next"]["path"], "/after/")


if __name__ == "__main__":
    unittest.main()
