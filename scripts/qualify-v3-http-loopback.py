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


if __name__ == "__main__":
    unittest.main()
