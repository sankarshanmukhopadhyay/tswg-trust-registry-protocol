#!/usr/bin/env python3
"""Replay a supplied candidate-v3 HTTP transcript through public schemas and the JS consumer.

A transcript is caller-supplied evidence, not proof that an HTTP exchange,
authorized publisher, independent implementation or live deployment existed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import unittest

import jsonschema

ROOT = Path(__file__).resolve().parents[1]
SCHEMAS = ROOT / "specification/v3/schemas"
LIMIT = 1024 * 1024
CONSUMER = r"""
const fs = require('node:fs');
const {classifyCandidateHttpResponse} = require('./development/verification-material/candidate-http-contract');
const exchange = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(classifyCandidateHttpResponse(
  exchange.request, exchange.http_status, exchange.content_type,
  exchange.body, exchange.negotiation || {})));
"""


def contract_check(exchange: object) -> dict:
    """Check one supplied exchange without inventing its provenance or authority."""
    base = {"wire_and_consumer_valid": False,
            "publisher_authenticity": "not-assessed",
            "independent_interoperability": "not-established",
            "negotiation_provenance": "caller-supplied-unverified"}
    if not isinstance(exchange, dict):
        return {**base, "reason": "transcript-not-object"}
    status = exchange.get("http_status")
    if type(status) is not int or status not in {200, 400, 406, 409, 422, 503}:
        return {**base, "reason": "unsupported-http-status"}
    content_type = exchange.get("content_type")
    if not isinstance(content_type, str):
        return {**base, "reason": "missing-content-type"}
    if not isinstance(exchange.get("negotiation", {}), dict):
        return {**base, "reason": "invalid-negotiation-input"}
    media = content_type.split(";", 1)[0].strip().lower()
    expected_media = "application/json" if status == 200 else "application/problem+json"
    if media != expected_media:
        return {**base, "reason": "media-type-mismatch"}
    try:
        for name, value in (("QualifiedRequest", exchange.get("request")),
                            ("SemanticResponse" if status == 200 else "Problem",
                             exchange.get("body"))):
            schema = json.loads((SCHEMAS / f"http-{name}.schema.json").read_text(encoding="utf-8"))
            validator = jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker())
            if not validator.is_valid(value):
                return {**base, "reason": f"{name}-schema-invalid"}
    except (OSError, ValueError, jsonschema.SchemaError):
        return {**base, "reason": "public-schema-unavailable-or-invalid"}
    try:
        processed = subprocess.run(["node", "-e", CONSUMER], input=json.dumps(exchange),
                                   cwd=ROOT, text=True, capture_output=True,
                                   timeout=15, check=True)
        outcome = json.loads(processed.stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired, subprocess.CalledProcessError):
        return {**base, "reason": "reference-consumer-unavailable"}
    if outcome.get("valid") is not True:
        return {**base, "reason": "reference-consumer-rejected",
                "consumer_errors": outcome.get("errors", [])}
    decision = outcome.get("response", {}).get("decision") if status == 200 else None
    return {**base, "wire_and_consumer_valid": True,
            "classification": outcome["kind"],
            **({"semantic_decision": decision} if decision is not None else {})}


def replay_file(path: Path) -> dict:
    try:
        data = path.read_bytes()
    except OSError:
        return {"wire_and_consumer_valid": False, "reason": "transcript-unavailable",
                "publisher_authenticity": "not-assessed",
                "independent_interoperability": "not-established"}
    if len(data) > LIMIT:
        return {"wire_and_consumer_valid": False, "reason": "transcript-too-large",
                "publisher_authenticity": "not-assessed",
                "independent_interoperability": "not-established"}
    digest = hashlib.sha256(data).hexdigest()
    try:
        exchange = json.loads(data)
    except (ValueError, UnicodeDecodeError):
        exchange = None
    return {"transcript_sha256": digest, **contract_check(exchange)}


class TranscriptQualification(unittest.TestCase):
    REQUEST = {"trqp_version": "3.0-candidate", "proposition_type": "authorization",
               "entity_id": "did:example:alice", "authority_id": "did:example:registry",
               "action": "issue", "resource": "credential:licence"}

    def case(self, status=200, **changes):
        request = self.REQUEST
        body = {"evaluated_proposition": request, "decision": "positive",
                "reason": "established", "evaluation_time": "2026-12-25T00:00:00Z",
                "evidence_state": "sufficient", "authorized": True}
        exchange = {"request": request, "http_status": status,
                    "content_type": "application/json" if status == 200 else "application/problem+json",
                    "body": body if status == 200 else
                    {"type": "about:blank", "title": "Unavailable", "status": status}}
        exchange.update(changes)
        return exchange

    def test_valid_semantic_and_problem_are_not_external_authority(self):
        for exchange, expected in ((self.case(), "semantic-result"),
                                   (self.case(503), "processing-failure")):
            result = contract_check(exchange)
            self.assertTrue(result["wire_and_consumer_valid"], result)
            self.assertEqual(result["classification"], expected)
            self.assertEqual(result["publisher_authenticity"], "not-assessed")
            self.assertEqual(result["independent_interoperability"], "not-established")

    def test_schema_valid_wrong_echo_is_rejected_by_real_consumer(self):
        original = self.case()
        forged = dict(original["body"], evaluated_proposition=dict(self.REQUEST, resource="other"))
        result = contract_check(self.case(body=forged))
        self.assertEqual(result["reason"], "reference-consumer-rejected")
        self.assertIn("proposition-binding-mismatch", result["consumer_errors"])

    def test_hybrid_problem_and_media_mismatch_rejected(self):
        problem = self.case(503)
        mixed = dict(problem["body"], evaluated_proposition=self.REQUEST)
        self.assertEqual(contract_check(self.case(503, body=mixed))["reason"], "Problem-schema-invalid")
        self.assertEqual(contract_check(self.case(content_type="application/problem+json"))["reason"],
                         "media-type-mismatch")

    def test_unnegotiated_profile_and_nonpositive_producer_result(self):
        req = dict(self.REQUEST, required_profiles=["strict-audit"])
        result = contract_check(self.case(request=req, body=dict(self.case()["body"],
                                     evaluated_proposition=req)))
        self.assertEqual(result["reason"], "reference-consumer-rejected")
        self.assertIn("required-profile-unverified:strict-audit", result["consumer_errors"])
        indet = dict(self.case()["body"], decision="indeterminate",
                     reason="evidence-incomplete", evidence_state="incomplete", authorized=False)
        result = contract_check(self.case(body=indet))
        self.assertTrue(result["wire_and_consumer_valid"])
        self.assertEqual(result["semantic_decision"], "indeterminate")

    def test_invalid_request_and_status_do_not_reach_consumer(self):
        self.assertEqual(contract_check(self.case(request=dict(self.REQUEST, entity_id="")))["reason"],
                         "QualifiedRequest-schema-invalid")
        self.assertEqual(contract_check(self.case(http_status=True))["reason"], "unsupported-http-status")
        self.assertEqual(contract_check(self.case(201))["reason"], "unsupported-http-status")
        self.assertEqual(contract_check(self.case(negotiation=[]))["reason"], "invalid-negotiation-input")

    def test_replay_binding_is_raw_input_digest_not_source_authenticity(self):
        import tempfile
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp) / "exchange.json"
            raw = json.dumps(self.case()).encode("utf-8")
            p.write_bytes(raw)
            result = replay_file(p)
            self.assertEqual(result["transcript_sha256"], hashlib.sha256(raw).hexdigest())
            self.assertTrue(result["wire_and_consumer_valid"])
            self.assertEqual(result["independent_interoperability"], "not-established")
            p.write_bytes(b"not json")
            self.assertEqual(replay_file(p)["reason"], "transcript-not-object")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("transcript", nargs="?", type=Path)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        unittest.main(argv=[sys.argv[0]])
    else:
        if args.transcript is None:
            parser.error("supply a transcript JSON path or --self-test")
        report = replay_file(args.transcript)
        print(json.dumps(report, indent=2, sort_keys=True))
        raise SystemExit(0 if report["wire_and_consumer_valid"] else 1)
