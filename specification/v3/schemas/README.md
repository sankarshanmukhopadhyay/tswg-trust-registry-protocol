# TRQP v3 candidate schemas

This directory is the public discovery surface for the downstream candidate HTTP contract and development schemas.

The executable source schemas are currently maintained at:

- [`../openapi.yaml`](../openapi.yaml) — public candidate HTTP request and semantic response schemas (`QualifiedRequest` and `SemanticResponse`)
- [`http-QualifiedRequest.schema.json`](http-QualifiedRequest.schema.json), [`http-SemanticResponse.schema.json`](http-SemanticResponse.schema.json), [`http-Problem.schema.json`](http-Problem.schema.json) — standalone JSON Schema Draft 2020-12 packages generated from the public OpenAPI components
- [`../../../development/verification-material/schemas/request.schema.json`](../../../development/verification-material/schemas/request.schema.json) — development reference request model
- [`../../../development/verification-material/schemas/response.schema.json`](../../../development/verification-material/schemas/response.schema.json) — legacy development evidence-aware response model

The development files retain historical `wp7-*` placeholder `$id` values; these are not resolvable public schema locations or adopted identifiers. The development response uses `authoritative-negative` and `time_evaluated`. The public HTTP response uses `negative` and `evaluation_time`. They are distinct contracts; consumers must not substitute one schema for the other. The checked one-way adapter and its limits are described in [`../guides/MIGRATION-FROM-V2.md`](../guides/MIGRATION-FROM-V2.md).

Regenerate the standalone HTTP packages with `python scripts/package-v3-http-schemas.py --write` from the repository root. CI runs the script without `--write` and fails on drift. These packages contain no independently assigned public `$id`; use their versioned repository paths. JSON Schema alone cannot verify that `evaluated_proposition` matches the request actually issued, that a reason is authorized by negotiated profiles, or that evidence is authoritative. Relying consumers must apply those checks separately.



The discovery/negotiation capability contract is additionally maintained as [`../../../development/verification-material/schemas/capability.schema.json`](../../../development/verification-material/schemas/capability.schema.json). For a `3.0-candidate` declaration, that schema requires explicit `processing_semantics` and `supported_context`; these fields are consumed by the candidate negotiation contract and may not be supplied from hidden defaults.

A future schema-publication tranche may physically promote/rename the JSON Schema files once final upstream naming and identifiers are decided. Until then, implementations should treat the candidate specification and OpenAPI contract as the public navigation surface and the source JSON Schemas as executable validation artifacts.

Schema acceptance does not override normative semantics: unsupported decision-critical context, material qualification, negotiation failure or insufficient evidence must still fail according to the candidate specification.
