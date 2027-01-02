#!/usr/bin/env python3
"""Parse the downstream candidate OpenAPI contract and reject unresolved local schema references."""
from pathlib import Path
import unittest
import yaml


class UniqueKeyLoader(yaml.SafeLoader):
    """Reject YAML mappings that would silently overwrite earlier contract members."""


def construct_unique_mapping(loader, node):
    mapping = {}
    for key_node, value_node in node.value:
        key = loader.construct_object(key_node, deep=True)
        try:
            duplicate = key in mapping
        except TypeError as exc:
            raise yaml.constructor.ConstructorError(
                None, None, "unhashable mapping key", key_node.start_mark
            ) from exc
        if duplicate:
            raise yaml.constructor.ConstructorError(
                None, None, f"duplicate mapping key: {key}", key_node.start_mark
            )
        mapping[key] = loader.construct_object(value_node, deep=True)
    return mapping


UniqueKeyLoader.add_constructor(
    yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, construct_unique_mapping
)

CONTRACT = Path(__file__).resolve().parents[1] / "specification/v3/openapi.yaml"


def validate(source):
    document = yaml.load(source, Loader=UniqueKeyLoader)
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
    # A well-formed OpenAPI document can still weaken mandatory candidate
    # processing and decision semantics. Guard the public HTTP consumer path,
    # not only YAML parsing and reference resolution.
    post = document.get("paths", {}).get("/trqp/v3/query", {}).get("post", {})
    responses = post.get("responses", {})
    expected_responses = {
        "200": "SemanticResponse",
        "400": "Problem",
        "406": "Problem",
        "409": "Problem",
        "422": "Problem",
        "503": "Problem",
    }
    for status, name in expected_responses.items():
        media_type = "application/json" if status == "200" else "application/problem+json"
        actual = responses.get(status, {}).get("content", {}).get(media_type, {}).get("schema", {}).get("$ref")
        if actual != f"#/components/schemas/{name}":
            raise ValueError(f"HTTP {status} must use the {name} contract")

    request = schemas["QualifiedRequest"]
    if request.get("additionalProperties") is not False:
        raise ValueError("qualified request must reject undeclared top-level members")
    if not {"trqp_version", "proposition_type", "entity_id", "authority_id", "action", "resource"} <= set(request.get("required", [])):
        raise ValueError("qualified request lost mandatory proposition fields")
    if request.get("properties", {}).get("trqp_version", {}).get("const") != "3.0-candidate":
        raise ValueError("candidate request version is not fixed")

    if request.get("properties", {}).get("proposition_type", {}).get("enum") != ["authorization", "recognition"]:
        raise ValueError("proposition type must distinguish authorization and recognition")
    problem = schemas["Problem"]
    prohibited_problem = problem.get("not", {}).get("anyOf", [])
    reserved = ["decision","authorized","recognized","evaluated_proposition","evaluation_time","evidence_state","evidence","grounding","effective_at","evidence_as_of"]
    if not all({"required": [field]} in prohibited_problem for field in reserved):
        raise ValueError("processing Problem permits semantic-result members")
    response = schemas["SemanticResponse"]
    prohibited = response.get("not", {}).get("anyOf", [])
    if not all({"required": [field]} in prohibited for field in ("time_evaluated", "time_requested")):
        raise ValueError("semantic response permits legacy wire time aliases")
    if response.get("properties", {}).get("evaluated_proposition", {}).get("$ref") != "#/components/schemas/QualifiedRequest":
        raise ValueError("semantic response is not bound to the qualified request")
    if not {"evaluated_proposition", "decision", "reason", "evaluation_time", "evidence_state"} <= set(response.get("required", [])):
        raise ValueError("semantic response lost mandatory decision or evidence fields")
    decisions = response.get("properties", {}).get("decision", {}).get("enum", [])
    if not isinstance(decisions, list) or set(decisions) != {"positive", "negative", "indeterminate", "not-applicable"} or len(decisions) != 4:
        raise ValueError("semantic decision classes differ from the public candidate contract")
    return document


class ContractTests(unittest.TestCase):
    def test_current_contract_parses_and_resolves(self):
        validate(CONTRACT.read_text(encoding="utf-8"))

    def test_semantic_fields_in_problem_mutation_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace("          - required: [evaluated_proposition]\\n", "", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "processing Problem permits semantic-result"):
            validate(broken)

    def test_legacy_time_alias_mutation_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace("          - required: [time_evaluated]\n", "", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "legacy wire time aliases"):
            validate(broken)

    def test_unterminated_yaml_quote_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace("pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*:.+$'",
                                "pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*:.+$", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaises(yaml.YAMLError):
            validate(broken)

    def test_duplicate_contract_member_fails_even_if_values_agree(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace("openapi: 3.1.0", "openapi: 3.1.0\nopenapi: 3.1.0", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(yaml.constructor.ConstructorError, "duplicate mapping key"):
            validate(broken)

    def test_duplicate_nested_schema_member_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace("    QualifiedRequest:\n", "    QualifiedRequest:\n      type: object\n", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(yaml.constructor.ConstructorError, "duplicate mapping key"):
            validate(broken)

    def test_missing_local_schema_reference_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace("#/components/schemas/Problem", "#/components/schemas/MissingProblem", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "unresolved schema reference"):
            validate(broken)


    def test_removing_proposition_type_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace(
            "required: [trqp_version, proposition_type, entity_id, authority_id, action, resource]",
            "required: [trqp_version, entity_id, authority_id, action, resource]", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "lost mandatory proposition"):
            validate(broken)

    def test_removing_response_proposition_binding_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace(
            "required: [evaluated_proposition, decision, reason, evaluation_time, evidence_state]",
            "required: [decision, reason, evaluation_time, evidence_state]", 1)
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "semantic response lost mandatory"):
            validate(broken)

    def test_removing_semantic_decision_requirement_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace(
            "required: [evaluated_proposition, decision, reason, evaluation_time, evidence_state]",
            "required: [evaluated_proposition, reason, evaluation_time, evidence_state]", 1
        )
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "semantic response lost mandatory"):
            validate(broken)

    def test_weakening_semantic_decision_vocabulary_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace(
            "enum: [positive, negative, indeterminate, not-applicable]",
            "enum: [positive, negative, indeterminate]", 1
        )
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "semantic decision classes"):
            validate(broken)

    def test_transport_success_cannot_use_processing_problem_schema(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace(
            "description: Semantic evaluation completed; inspect decision.\n"
            "          content:\n            application/json:\n              schema:\n"
            "                $ref: '#/components/schemas/SemanticResponse'",
            "description: Semantic evaluation completed; inspect decision.\n"
            "          content:\n            application/json:\n              schema:\n"
            "                $ref: '#/components/schemas/Problem'", 1
        )
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "HTTP 200 must use"):
            validate(broken)

    def test_processing_failure_cannot_use_semantic_response_schema(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace(
            "description: Required authoritative service/evidence is unavailable; not a semantic negative.\n"
            "          content:\n            application/problem+json:\n              schema:\n"
            "                $ref: '#/components/schemas/Problem'",
            "description: Required authoritative service/evidence is unavailable; not a semantic negative.\n"
            "          content:\n            application/problem+json:\n              schema:\n"
            "                $ref: '#/components/schemas/SemanticResponse'", 1
        )
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "HTTP 503 must use"):
            validate(broken)

    def test_removing_mandatory_proposition_identity_fails(self):
        source = CONTRACT.read_text(encoding="utf-8")
        broken = source.replace(
            "required: [trqp_version, proposition_type, entity_id, authority_id, action, resource]",
            "required: [trqp_version, proposition_type, entity_id, action, resource]", 1
        )
        self.assertNotEqual(source, broken)
        with self.assertRaisesRegex(ValueError, "lost mandatory proposition fields"):
            validate(broken)


if __name__ == "__main__":
    unittest.main()
