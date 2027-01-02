#!/usr/bin/env python3
"""Package public candidate HTTP schemas from OpenAPI without inventing new semantics."""
import argparse
import copy
import json
from pathlib import Path
import unittest

import jsonschema
import yaml

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "specification/v3/schemas"
COMPONENTS = ("QualifiedRequest", "SemanticResponse", "Problem")


def package(component):
    source = yaml.safe_load((ROOT / "specification/v3/openapi.yaml").read_text(encoding="utf-8"))
    schemas = source["components"]["schemas"]
    def convert(value):
        if isinstance(value, list):
            return [convert(v) for v in value]
        if isinstance(value, dict):
            return {k: (v.replace("#/components/schemas/", "#/$defs/", 1)
                        if k == "$ref" and isinstance(v, str) and v.startswith("#/components/schemas/")
                        else convert(v)) for k, v in value.items()}
        return value
    result = {"$schema": "https://json-schema.org/draft/2020-12/schema",
              "$comment": "Downstream candidate HTTP schema generated from specification/v3/openapi.yaml; not an adopted upstream identifier.",
              "$ref": f"#/$defs/{component}", "$defs": convert(copy.deepcopy(schemas))}
    jsonschema.Draft202012Validator.check_schema(result)
    return result


def rendered(component):
    return json.dumps(package(component), indent=2, ensure_ascii=False) + "\n"


class PackagingTests(unittest.TestCase):
    def test_committed_packages_match_openapi(self):
        for name in COMPONENTS:
            with self.subTest(name=name):
                self.assertEqual((PUBLIC / f"http-{name}.schema.json").read_text(encoding="utf-8"), rendered(name))

    def test_wire_examples_and_false_success(self):
        request = {"trqp_version": "3.0-candidate", "proposition_type": "authorization",
                   "entity_id": "did:example:alice", "authority_id": "did:example:registry",
                   "action": "issue", "resource": "credential:licence"}
        response = {"evaluated_proposition": request, "decision": "negative", "reason": "revoked",
                    "evaluation_time": "2026-12-25T00:00:00Z", "evidence_state": "sufficient", "authorized": False}
        req = jsonschema.Draft202012Validator(package("QualifiedRequest"), format_checker=jsonschema.FormatChecker())
        res = jsonschema.Draft202012Validator(package("SemanticResponse"), format_checker=jsonschema.FormatChecker())
        self.assertTrue(req.is_valid(request))
        self.assertTrue(res.is_valid(response))
        problem = jsonschema.Draft202012Validator(package("Problem"))
        base_problem = {"type": "about:blank", "title": "Unavailable", "status": 503}
        self.assertTrue(problem.is_valid(base_problem))
        self.assertTrue(problem.is_valid(dict(base_problem, request_id="opaque-correlation")))
        for field in ["decision","authorized","recognized","evaluated_proposition","evaluation_time","evidence_state","evidence","grounding","effective_at","evidence_as_of"]:
            self.assertFalse(problem.is_valid(dict(base_problem, **{field: "semantic-data"})), field)
        self.assertFalse(req.is_valid(dict(request, proposition_type="unknown")))
        self.assertFalse(res.is_valid(dict(response, time_evaluated=response["evaluation_time"])))
        self.assertFalse(res.is_valid(dict(response, evaluated_proposition=dict(request, entity_id=""))))
        # Structural validity cannot establish that the echoed proposition is the one asked.
        self.assertTrue(res.is_valid(dict(response, evaluated_proposition=dict(request, entity_id="did:example:bob"))))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    if args.write:
        for component in COMPONENTS:
            (PUBLIC / f"http-{component}.schema.json").write_text(rendered(component), encoding="utf-8")
    else:
        unittest.main(argv=[__file__])
