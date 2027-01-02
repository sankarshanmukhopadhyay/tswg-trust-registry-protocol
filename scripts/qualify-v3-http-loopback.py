#!/usr/bin/env python3
"""Exercise an independently serialized fixture over real loopback HTTP.

This checks transport framing, public schemas and the JS relying consumer. The
fixture has no authoritative registry or governance policy and is not external
producer interoperability or evidence sufficiency assurance.
"""
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import threading
import unittest

import jsonschema

ROOT = Path(__file__).resolve().parents[1]
SCHEMAS = ROOT / "specification/v3/schemas"
REQUEST = {"trqp_version": "3.0-candidate", "proposition_type": "authorization",
           "entity_id": "did:example:alice", "authority_id": "did:example:registry",
           "action": "issue", "resource": "credential:licence"}


def schema_valid(kind, value):
    schema = json.loads((SCHEMAS / f"http-{kind}.schema.json").read_text())
    return jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker()).is_valid(value)


def semantic(request, **changes):
    return {"evaluated_proposition": request, "decision": "positive", "reason": "established",
            "evaluation_time": "2026-12-25T00:00:00Z", "evidence_state": "sufficient",
            "authorized": True, "evidence": [], **changes}



# Deliberately record-backed local implementation, distinct from the echo
# fixture. These are repository-controlled records, not authenticated registry
# state or independently operated authority evidence.
MATERIAL_REQUEST = {
    **REQUEST,
    "context": {"verification_material": "urn:key:one"},
    "critical_context": ["verification_material"],
}
RECORD = {
    "entity_id": MATERIAL_REQUEST["entity_id"],
    "authority_id": MATERIAL_REQUEST["authority_id"],
    "action": MATERIAL_REQUEST["action"],
    "resource": MATERIAL_REQUEST["resource"],
    "verification_material": "urn:key:one",
    "source_id": "urn:example:record:1",
    "state": "valid",
    "authoritative": True,
    "complete_for_scope": True,
}


def record_backed_reply(request, records):
    """Local material-qualified producer. Unproven absence is never negative."""
    if request.get("required_profiles"):
        return 406, "application/problem+json", {
            "type": "about:blank", "title": "Required profile unavailable", "status": 406}
    context = request.get("context") or {}
    critical = request.get("critical_context") or []
    if not isinstance(context, dict) or not isinstance(critical, list) or (
        "verification_material" not in critical or
        not isinstance(context.get("verification_material"), str) or
        any(key != "verification_material" for key in critical)
    ):
        return 422, "application/problem+json", {
            "type": "about:blank", "title": "Unsupported material context", "status": 422}
    dimensions = ("entity_id", "authority_id", "action", "resource")
    matching = [
        record for record in records
        if all(record.get(key) == request.get(key) for key in dimensions)
        and record.get("verification_material") == context["verification_material"]
    ]
    evidence = [{"source_id": record["source_id"],
                 "authoritative": record.get("authoritative") is True,
                 "complete_for_scope": record.get("complete_for_scope") is True}
                for record in matching]
    if not matching:
        outcome = ("indeterminate", "evidence-incomplete", "incomplete")
    elif any(record.get("authoritative") is not True for record in matching):
        outcome = ("indeterminate", "source-non-authoritative", "non-authoritative")
    elif any(record.get("complete_for_scope") is not True for record in matching):
        outcome = ("indeterminate", "evidence-incomplete", "incomplete")
    elif len(matching) != 1:
        outcome = ("indeterminate", "evidence-conflicting", "conflicting")
    elif matching[0].get("state") == "valid":
        outcome = ("positive", "established", "sufficient")
    elif matching[0].get("state") == "revoked":
        outcome = ("negative", "revoked", "sufficient")
    else:
        outcome = ("indeterminate", "evidence-unknown", "unknown")
    decision, reason, evidence_state = outcome
    return 200, "application/json", {
        "evaluated_proposition": request,
        "decision": decision, "reason": reason,
        "evaluation_time": "2026-12-25T00:00:00Z",
        "evidence_state": evidence_state,
        "authorized": decision == "positive",
        "evidence": evidence,
    }


class FixtureHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        request = json.loads(raw)
        self.server.observed = (self.path, request, self.headers.get("Content-Type"))
        status, media, body = self.server.reply(request)
        payload = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", media)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *_):
        pass


def relying_judgment(request, status, media, body, negotiation=None):
    script = """
const {classifyCandidateHttpResponse} = require('./development/verification-material/candidate-http-contract');
const fs = require('node:fs');
const x = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(classifyCandidateHttpResponse(x.request, x.status,
  x.media, x.body, x.negotiation)));
"""
    result = subprocess.run(["node", "-e", script], input=json.dumps({
        "request": request, "status": status, "media": media, "body": body,
        "negotiation": negotiation or {}
    }), text=True, capture_output=True, cwd=ROOT, check=True, timeout=15)
    return json.loads(result.stdout)


class LoopbackQualification(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), FixtureHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def exchange(self, request, reply, negotiation=None):
        self.assertTrue(schema_valid("QualifiedRequest", request))
        self.server.reply = reply
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        try:
            connection.request("POST", "/trqp/v3/query", body=json.dumps(request),
                               headers={"Content-Type": "application/json"})
            received = connection.getresponse()
            status, media = received.status, received.getheader("Content-Type")
            body = json.loads(received.read())
        finally:
            connection.close()
        self.assertEqual(self.server.observed, ("/trqp/v3/query", request, "application/json"))
        return status, media, body, relying_judgment(request, status, media, body, negotiation)

    def test_semantic_positive_negative_and_indeterminate_over_http(self):
        for changes, expected in [({}, "positive"),
                                  ({"decision": "negative", "reason": "revoked", "authorized": False}, "negative"),
                                  ({"decision": "indeterminate", "reason": "evidence-incomplete",
                                    "evidence_state": "incomplete", "authorized": False}, "indeterminate")]:
            with self.subTest(expected=expected):
                status, media, body, judged = self.exchange(REQUEST, lambda r: (
                    200, "application/json; charset=utf-8", semantic(r, **changes)))
                self.assertEqual(status, 200)
                self.assertTrue(schema_valid("SemanticResponse", body))
                self.assertEqual(judged["kind"], "semantic-result")
                self.assertEqual(judged["response"]["decision"], expected)

    def test_schema_valid_substitution_and_unnegotiated_profile_fail_closed(self):
        _, _, body, judged = self.exchange(REQUEST, lambda r: (200, "application/json",
            semantic(dict(r, entity_id="did:example:bob"))))
        self.assertTrue(schema_valid("SemanticResponse", body))
        self.assertFalse(judged["valid"])
        self.assertIn("proposition-binding-mismatch", judged["errors"])
        profiled = dict(REQUEST, required_profiles=["strict-audit"])
        _, _, body, judged = self.exchange(profiled, lambda r: (200, "application/json", semantic(r)))
        self.assertTrue(schema_valid("SemanticResponse", body))
        self.assertIn("required-profile-unverified:strict-audit", judged["errors"])

    def test_impossible_calendar_and_legacy_alias_fail_at_relying_boundary(self):
        _, _, body, judged = self.exchange(REQUEST, lambda r: (200, "application/json",
            semantic(r, evaluation_time="2026-02-30T00:00:00Z")))
        # Some schema format checkers accept a shaped but impossible date.
        self.assertFalse(judged["valid"])
        self.assertIn("missing-or-invalid-evaluation-time", judged["errors"])
        _, _, body, judged = self.exchange(REQUEST, lambda r: (200, "application/json",
            semantic(r, time_evaluated="2026-12-25T00:00:00Z")))
        self.assertFalse(schema_valid("SemanticResponse", body))
        self.assertIn("legacy-wire-time-alias", judged["errors"])

    def test_processing_problem_status_media_and_semantic_leak(self):
        problem = {"type": "about:blank", "title": "Unsupported critical semantics", "status": 422}
        status, _, body, judged = self.exchange(REQUEST, lambda _: (422, "application/problem+json", problem))
        self.assertTrue(schema_valid("Problem", body))
        self.assertEqual(judged["kind"], "processing-failure")
        self.assertEqual(status, 422)
        _, _, _, judged = self.exchange(REQUEST, lambda _: (422, "application/json", semantic(REQUEST)))
        self.assertFalse(judged["valid"])
        _, _, _, judged = self.exchange(REQUEST, lambda _: (422, "application/problem+json",
            dict(problem, decision="negative")))
        self.assertFalse(judged["valid"])
        for field in ['decision','authorized','recognized','evaluated_proposition','evaluation_time','evidence_state','evidence','grounding','effective_at','evidence_as_of']:
            with self.subTest(field=field):
                _, _, mixed, checked = self.exchange(REQUEST, lambda _, field=field: (
                    422, "application/problem+json", dict(problem, **{field: "untrusted"})))
                self.assertFalse(schema_valid("Problem", mixed))
                self.assertFalse(checked["valid"])
                self.assertEqual(checked["kind"], "invalid-http-contract")
        _, _, extended, checked = self.exchange(REQUEST, lambda _: (
            422, "application/problem+json", dict(problem, request_id="opaque-correlation")))
        self.assertTrue(schema_valid("Problem", extended))
        self.assertTrue(checked["valid"])


    def test_record_backed_producer_uses_exact_material_and_no_unproven_negative(self):
        request = MATERIAL_REQUEST
        status, _, body, judged = self.exchange(request, lambda r: record_backed_reply(r, [RECORD]))
        self.assertEqual(status, 200)
        self.assertTrue(schema_valid("SemanticResponse", body))
        self.assertTrue(judged["valid"])
        self.assertEqual(judged["response"]["decision"], "positive")

        for change in (
            {"resource": "credential:other"},
            {"action": "revoke"},
            {"entity_id": "did:example:other"},
            {"authority_id": "did:example:other"},
            {"context": {"verification_material": "urn:key:other"}},
        ):
            with self.subTest(change=change):
                altered = dict(request, **change)
                _, _, result, checked = self.exchange(
                    altered, lambda r: record_backed_reply(r, [RECORD]))
                self.assertTrue(checked["valid"])
                self.assertEqual(result["decision"], "indeterminate")
                self.assertEqual(result["evidence_state"], "incomplete")
                self.assertFalse(result["authorized"])

    def test_record_backed_producer_distinguishes_revocation_conflict_and_insufficiency(self):
        fixtures = [
            ([dict(RECORD, state="revoked")], "negative", "sufficient"),
            ([dict(RECORD, complete_for_scope=False)], "indeterminate", "incomplete"),
            ([dict(RECORD, authoritative=False)], "indeterminate", "non-authoritative"),
            ([dict(RECORD), dict(RECORD, source_id="urn:example:record:conflict",
                                state="revoked")], "indeterminate", "conflicting"),
            ([dict(RECORD, state="unknown")], "indeterminate", "unknown"),
            ([], "indeterminate", "incomplete"),
        ]
        for records, decision, evidence_state in fixtures:
            with self.subTest(decision=decision, evidence_state=evidence_state):
                _, _, result, checked = self.exchange(
                    MATERIAL_REQUEST, lambda r: record_backed_reply(r, records))
                self.assertTrue(schema_valid("SemanticResponse", result))
                self.assertTrue(checked["valid"])
                self.assertEqual(result["decision"], decision)
                self.assertEqual(result["evidence_state"], evidence_state)
                self.assertEqual(result["authorized"], False)

    def test_record_backed_producer_rejects_unsupported_profile_or_context(self):
        for request in (
            dict(MATERIAL_REQUEST, required_profiles=["strict-audit"]),
            dict(MATERIAL_REQUEST, context={"verification_material": "urn:key:one",
                                           "jurisdiction": "XX"},
                 critical_context=["verification_material", "jurisdiction"]),
        ):
            with self.subTest(request=request):
                status, _, body, judged = self.exchange(
                    request, lambda r: record_backed_reply(r, [RECORD]))
                self.assertIn(status, (406, 422))
                self.assertTrue(schema_valid("Problem", body))
                self.assertTrue(judged["valid"])
                self.assertEqual(judged["kind"], "processing-failure")


if __name__ == "__main__":
    unittest.main()
