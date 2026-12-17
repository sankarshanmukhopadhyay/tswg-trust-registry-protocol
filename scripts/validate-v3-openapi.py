#!/usr/bin/env python3
"""Parse the downstream candidate OpenAPI contract and reject unresolved local schema references."""
from pathlib import Path
import unittest
import yaml

CONTRACT = Path(__file__).resolve().parents[1] / "specification/v3/openapi.yaml"


def validate(source):
    document = yaml.safe_load(source)
    if not isinstance(document, dict) or document.get("openapi") != "3.1.0":
        raise ValueError("expected an OpenAPI 3.1.0 document")
    schemas = document.get("components", {}).get("schemas", {})
    if not isinstance(schemas, dict):
        raise ValueError("missing schema registry")
    for name in ("QualifiedRequest", "SemanticResponse", "Grounding", "Problem"):
        if name not in schemas:
            raise ValueError(f"missing schema: {name}")

    def check(node):
        if isinstance(node, dict):
            ref = node.get("$ref")
            if isinstance(ref, str) and ref.startswith("#/components/schemas/"):
                if ref.removeprefix("#/components/schemas/") not in schemas:
                    raise ValueError(f"unresolved schema reference: {ref}")
            for value in node.values():
                check(value)
        elif isinstance(node, list):
            for value in node:
                check(value)

    check(document)
    return document


class ContractTests(unittest.TestCase):
    def test_current_contract_parses_and_resolves(self):
        validate(CONTRACT.read_text(encoding="utf-8"))

    def test_unterminated_yaml_quote_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace("pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*:.+$'",
                                "pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*:.+$", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaises(yaml.YAMLError):
            validate(broken)

    def test_missing_local_schema_reference_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace("#/components/schemas/Problem", "#/components/schemas/MissingProblem", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "unresolved schema reference"):
            validate(broken)


if __name__ == "__main__":
    unittest.main()
