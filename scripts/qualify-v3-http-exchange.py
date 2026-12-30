#!/usr/bin/env python3
"""Check the candidate reference serializer, public schema and relying consumer together."""
import json
from pathlib import Path
import subprocess
import unittest

import jsonschema
import yaml

ROOT = Path(__file__).resolve().parents[1]
CONTRACT = yaml.safe_load((ROOT / "specification/v3/openapi.yaml").read_text())
SCHEMAS = CONTRACT["components"]["schemas"]


def schema_valid(kind, value):
    schema = {"components": {"schemas": SCHEMAS}, "$ref": f"#/components/schemas/{kind}"}
    jsonschema.Draft202012Validator.check_schema(schema)
    return not list(jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker()).iter_errors(value))


def reference_exchange(request, legacy, received=None):
    script = """
const {serializeDevelopmentResponse,validateCandidateExchange} =
  require('./development/verification-material/candidate-http-contract');
const fs = require('node:fs');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const wire = serializeDevelopmentResponse(input.request, input.legacy);
const received = input.received === null ? wire : input.received;
process.stdout.write(JSON.stringify({wire, judgment:validateCandidateExchange(input.request, received)}));
"""
    result = subprocess.run(["node", "-e", script], input=json.dumps({
        "request": request, "legacy": legacy, "received": received
    }), text=True, capture_output=True, cwd=ROOT, check=True)
    return json.loads(result.stdout)


REQUEST = {"trqp_version": "3.0-candidate", "proposition_type": "authorization",
           "entity_id": "did:example:alice", "authority_id": "did:example:registry",
           "action": "issue", "resource": "credential:licence"}
LEGACY = {"decision": "authoritative-negative", "reason": "revoked",
          "time_evaluated": "2026-12-25T00:00:00Z", "evidence_state": "sufficient",
          "authorized": False, "evidence": []}


class CandidateExchangeQualification(unittest.TestCase):
    def test_reference_producer_wire_schema_and_consumer(self):
        result = reference_exchange(REQUEST, LEGACY)
        self.assertTrue(schema_valid("QualifiedRequest", REQUEST))
        self.assertTrue(schema_valid("SemanticResponse", result["wire"]))
        self.assertTrue(result["judgment"]["valid"])
        self.assertEqual(result["wire"]["decision"], "negative")
        self.assertNotIn("time_evaluated", result["wire"])

    def test_substituted_proposition_fails_even_when_schema_valid(self):
        wire = reference_exchange(REQUEST, LEGACY)["wire"]
        substituted = dict(wire, evaluated_proposition=dict(REQUEST, entity_id="did:example:bob"))
        self.assertTrue(schema_valid("SemanticResponse", substituted))
        self.assertIn("proposition-binding-mismatch", reference_exchange(REQUEST, LEGACY, substituted)["judgment"]["errors"])

    def test_ambiguous_timestamp_fails_both_boundaries(self):
        wire = reference_exchange(REQUEST, LEGACY)["wire"]
        ambiguous = dict(wire, time_evaluated=LEGACY["time_evaluated"])
        self.assertFalse(schema_valid("SemanticResponse", ambiguous))
        self.assertIn("legacy-wire-time-alias", reference_exchange(REQUEST, LEGACY, ambiguous)["judgment"]["errors"])

    def test_cross_type_boolean_is_rejected_by_consumer(self):
        wire = reference_exchange(REQUEST, LEGACY)["wire"]
        wrong_type = dict(wire, recognized=True)
        self.assertIn("cross-type-recognition", reference_exchange(REQUEST, LEGACY, wrong_type)["judgment"]["errors"])


if __name__ == "__main__":
    unittest.main()
