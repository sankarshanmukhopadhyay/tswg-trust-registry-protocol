#!/usr/bin/env python3
"""Validate worked HTTP examples against the public candidate contract."""
import json
from pathlib import Path
import re
import subprocess
import unittest

import jsonschema

ROOT = Path(__file__).resolve().parents[1]
TEXT = (ROOT / "specification/v3/examples/README.md").read_text()
SCHEMAS = ROOT / "specification/v3/schemas"


def examples():
    sections = {}
    for match in re.finditer(r"^## (\d+)\. [^\n]+\n(.*?)(?=^## \d+\. |\Z)", TEXT, re.M | re.S):
        number = int(match.group(1))
        sections[number] = [json.loads(block) for block in re.findall(r"```json\n(.*?)```", match.group(2), re.S)]
    return sections


def valid(kind, value):
    schema = json.loads((SCHEMAS / f"http-{kind}.schema.json").read_text())
    return jsonschema.Draft202012Validator(schema, format_checker=jsonschema.FormatChecker()).is_valid(value)


def classify(request, response, negotiation):
    script = """
const {classifyCandidateHttpResponse} = require('./development/verification-material/candidate-http-contract');
const fs = require('node:fs');
const x = JSON.parse(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(classifyCandidateHttpResponse(x.request, 200,
  'application/json', x.response, x.negotiation)));
"""
    result = subprocess.run(["node", "-e", script], input=json.dumps({
        "request": request, "response": response, "negotiation": negotiation
    }), text=True, capture_output=True, cwd=ROOT, check=True, timeout=15)
    return json.loads(result.stdout)


class WorkedExamples(unittest.TestCase):
    def test_all_http_responses_bind_to_their_issued_request(self):
        sections = examples()
        mapping = {1: 1, 2: 2, 3: 1, 4: 1, 5: 5, 9: 9, 12: 12, 14: 1}
        self.assertEqual({n for n, blocks in sections.items() for b in blocks if "decision" in b}, set(mapping))
        for section, issued_section in mapping.items():
            with self.subTest(section=section):
                requests = [b for b in sections[issued_section] if "trqp_version" in b]
                responses = [b for b in sections[section] if "decision" in b]
                self.assertEqual((len(requests), len(responses)), (1, 1))
                request, response = requests[0], responses[0]
                self.assertTrue(valid("QualifiedRequest", request))
                self.assertTrue(valid("SemanticResponse", response))
                self.assertEqual(response["evaluated_proposition"], request)
                negotiation = ({"verified_profiles": ["bitemporal-history"]} if section == 5 else
                               {"supported_context": ["principal_id", "delegation_evidence"]} if section == 9 else {})
                judgment = classify(request, response, negotiation)
                self.assertEqual(judgment["kind"], "semantic-result", judgment)

    def test_schema_valid_wrong_echo_is_rejected_by_consumer(self):
        request, response = examples()[1]
        substituted = dict(response, evaluated_proposition=dict(request, resource="urn:service:other"))
        self.assertTrue(valid("SemanticResponse", substituted))
        self.assertIn("proposition-binding-mismatch", classify(request, substituted, {})["errors"])


if __name__ == "__main__":
    unittest.main()
