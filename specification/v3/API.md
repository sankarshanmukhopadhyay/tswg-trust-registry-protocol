# TRQP v3 Candidate API Reference

> **Status:** downstream candidate HTTP-binding documentation. Core TRQP v3 semantics are transport-neutral; this document describes the candidate HTTP-facing developer contract without claiming upstream adoption.

## 1. Processing model

A client submits a bounded trust-registry proposition. The server validates the requested candidate processing contract, evaluates the exact proposition against authoritative evidence, and returns either a semantic decision or a processing/transport failure. Transport success is never itself a positive trust decision.

The candidate semantic request is represented below as `POST /trqp/v3/query`. The path is a downstream documentation convention for the candidate HTTP binding, not an adopted upstream endpoint identifier.

## 2. Query operation

### `POST /trqp/v3/query`

Evaluates one exact proposition.

**Content-Type:** `application/json`

### Request parameters

| Parameter | Type | Required | Meaning | Constraints / governance |
|---|---|---:|---|---|
| `proposition_type` | enum | yes | Exact question being asked: `authorization` or direct `recognition`. | A positive answer to one kind is never a positive answer to the other. This is a breaking candidate-v3 request obligation; legacy candidate requests must explicitly migrate. |
| `trqp_version` | string | yes | Processing contract requested by the client. | Candidate value is `3.0-candidate`. Acceptance does not by itself prove semantic support; negotiation obligations still apply. |
| `entity_id` | string | yes | Semantic principal/entity whose registry proposition is being evaluated. | MUST NOT be inferred to mean endpoint identity, runtime agent identity, controller, or verification material unless the applicable proposition explicitly makes them identical. |
| `authority_id` | string | yes | Authority/registry scope against which the proposition is evaluated. | Routing/discovery metadata MUST NOT substitute for authority identity. |
| `action` | string | yes | Bounded action relevant to the proposition. | Changing action changes the proposition and requires re-evaluation. |
| `resource` | string | yes | Bounded resource/object relevant to the proposition. | Changing resource changes the proposition and requires re-evaluation. |
| `context` | object | conditional | Additional decision-relevant values. | Members declared in `critical_context` become mandatory processing semantics. Unknown non-critical members may be handled by the negotiated profile/binding. |
| `context.effective_at` / `context.evidence_as_of` | RFC 3339 date-time | conditional | Bitemporal historical subject and evidence-cutoff coordinates. | Must both be critical and require the `bitemporal-history` processing profile. |
| `context.time` | RFC 3339 date-time | no | Time supplied as contextual input. | Do not confuse with the candidate evaluation-time contract when an implementation exposes that separately. |
| `context.verification_material` | string | conditional | Exact key/certificate/material qualifier for material-bound evaluation. | Required when `verification_material` is critical. A mismatch MUST NOT fall back to principal-only positive. |
| `critical_context` | array[string] | no | Names of context members whose semantics cannot be ignored. | Unsupported critical semantics fail closed; they MUST NOT be dropped to obtain an answer. |
| `required_profiles` | array[string] | no | Profiles whose mandatory semantics are required for this evaluation. | Profile label alone is insufficient; required semantics must be established before evaluation. |

### Request example

```json
{
  "trqp_version": "3.0-candidate",
  "proposition_type": "authorization",
  "entity_id": "did:example:agent-a",
  "authority_id": "did:example:registry",
  "action": "purchase",
  "resource": "urn:merchant:item:123",
  "critical_context": ["principal_id", "delegation_evidence"],
  "context": {
    "principal_id": "did:example:consumer",
    "delegation_evidence": "urn:evidence:delegation:1"
  },
  "required_profiles": ["candidate-delegated-authority"]
}
```

The exact agent/principal/delegation/action/resource proposition is evaluated. Agent identity or capability alone cannot manufacture authorization.

## 3. Response contract

A semantic response communicates the outcome of evaluating the proposition. Clients MUST inspect the semantic decision rather than infer it from HTTP success.

### Core response parameters

| Parameter | Type | Meaning | Governance |
|---|---|---|---|
| `evaluated_proposition` | object | Complete request as evaluated by the processor. | Required. A consumer MUST compare all fields with its original request before acting; this is not a claim of publisher authenticity. Access to the response must respect the request's confidentiality. |
| `decision` | enum | `positive`, `negative`, `indeterminate`, or `not-applicable`. | These values are semantically distinct and MUST NOT be collapsed into a boolean. |
| `reason` | string | Machine-actionable reason for the decision. | Clients SHOULD branch on stable machine-readable reasons, not human text. |
| `authorized` | boolean/null | Authorization result where the evaluated proposition includes authorization. | MUST NOT replace `decision`; absence/false does not by itself explain evidence sufficiency. |
| `recognized` | boolean/null | Direct recognition result where applicable. | Direct only; graph reachability MUST NOT manufacture recognition. |
| `evaluation_time` | date-time | Time at which the proposition was evaluated. | Historical evaluation must use evidence applicable to the requested/evaluated time. |
| `evidence_state` | enum | Sufficiency/quality state of decision evidence. | Candidate vocabulary: `sufficient`, `incomplete`, `stale`, `unavailable`, `non-authoritative`, `conflicting`, `unknown`. |
| `evidence` | array | Bounded evidence/provenance supporting interpretation/audit. | Disclosure SHOULD be minimized; authority, completeness, effective time and provenance must be sufficient for the applicable claim. |

### Positive example

```json
{
  "evaluated_proposition": {
    "trqp_version": "3.0-candidate",
    "proposition_type": "authorization",
    "entity_id": "did:example:agent-a",
    "authority_id": "did:example:registry",
    "action": "purchase",
    "resource": "urn:merchant:item:123",
    "critical_context": ["principal_id", "delegation_evidence"],
    "context": {
      "principal_id": "did:example:consumer",
      "delegation_evidence": "urn:evidence:delegation:1"
    },
    "required_profiles": ["candidate-delegated-authority"]
  },
  "decision": "positive",
  "reason": "evidence-supports-proposition",
  "authorized": true,
  "evaluation_time": "2026-09-14T00:00:00Z",
  "evidence_state": "sufficient",
  "evidence": [{"source_id":"urn:registry:evidence:42","authoritative":true,"complete_for_scope":true,"effective_from":"2026-09-01T00:00:00Z"}]
}
```

### R03–R07 candidate HTTP contract rules

These downstream HTTP decisions do not change approved v2 or establish upstream-adopted member spelling.

- **R03:** The HTTP wire values are `positive`, `negative`, `indeterminate`, and `not-applicable`, with `evaluation_time` for processing time. The older development reference model uses `authoritative-negative`/`time_evaluated`; it is **not** an alternative HTTP wire contract. Producers MUST migrate explicitly rather than accepting both representations as equivalent wire input.
- A candidate HTTP response carrying `time_evaluated` or `time_requested` is invalid even if `evaluation_time` is also present. This prevents ambiguous timestamp vocabularies from passing a relying consumer.
- **R04:** Core reasons are governed by decision class. Profile-specific reasons use `<required-profile>:<reason-code>`, the named profile MUST be present in the request's `required_profiles` **and** independently established by verified negotiation. A profile label in the request does not itself establish processing support. Unknown unnegotiated reasons are not a basis for a positive relying decision. A reason does not create semantic authority.
- A relying consumer MUST reject a conclusive candidate response if any requested profile has not been affirmatively verified, or if a non-core critical-context member lacks verified processing support. The reference consumer receives `verified_profiles` and `supported_context` from its caller; those arrays are assertions about prior negotiation, not proof of publisher authority or a substitute for authenticating the negotiation result.
- **R05:** `proposition_type` is mandatory. `authorization` results use `authorized`; direct `recognition` uses `recognized`. Cross-type booleans are not evidence of the other proposition and MUST be rejected by relying consumers. The candidate does not introduce transitive recognition.
- **R06:** `evaluated_proposition` is mandatory in the HTTP response and must reproduce the **exact request actually evaluated**. The relying consumer MUST compare it against the original request, including authority, subject, action, resource, context, critical members, required profiles and proposition type, before relying on the result. This intentionally uses structured comparison rather than an unspecified canonical digest. The recipient already has this request, but intermediaries, logs and caches MUST protect it; privacy-preserving alternative references require a separately specified, negotiated and auditable binding mechanism.
- **R07:** `evaluation_time` records the processor's determination time. `context.time` remains contextual input, not an alias for `evaluation_time`. Under `bitemporal-history`, `context.effective_at` is historical subject time and `context.evidence_as_of` is the independent authoritative recording cutoff. Both MUST remain critical and negotiated, and returned `effective_at`/`evidence_as_of` values MUST match the corresponding request coordinates.
- The reference HTTP consumer checks calendar and clock ranges for these RFC 3339 timestamp fields; a shaped but impossible date cannot qualify a semantic result. OpenAPI/JSON Schema `format: date-time` alone is insufficient to establish this, since format enforcement and calendar checking vary by validator. The reference consumer does not support leap-second notation.

A consumer-side reference validator for the candidate HTTP exchange is available at `development/verification-material/candidate-http-contract.js`, with substitution, cross-type, evidence and temporal negative cases in `tests/candidate-http-contract.test.js`. This validator is a **bounded reference**, not an adopted conformance certification; schema parity and independent interoperability still require verification.

### Candidate core reason-code registry for the HTTP reference consumer

Reason values below are checked by the bounded candidate HTTP consumer. Other reason vocabulary in the older evidence-aware development model is **not** automatically accepted on the HTTP wire.

| Semantic decision | Core reason codes |
| --- | --- |
| `positive` | `established`, `evidence-supports-proposition` |
| `negative` | `not-listed`, `revoked`, `expired`, `superseded`, `wrong-purpose`, `wrong-resource`, `material-mismatch` |
| `indeterminate` | `source-unavailable`, `source-non-authoritative`, `evidence-incomplete`, `evidence-stale`, `evidence-conflicting`, `evidence-unknown`, `historical-evidence-incomplete`, `unsupported-critical-context`, `required-profile-unsupported`, `profile-contract-unsatisfied` |
| `not-applicable` | `outside-scope` |

A profile-specific reason must be namespaced to a **verified negotiated** required profile. Consumers MUST NOT treat an unrecognized, unauthenticated or unnegotiated reason as evidence supporting authority. A namespaced reason cannot redefine the core meaning of a decision. The reference checker validates the relationship to the caller's supplied verified-negotiation context; it cannot itself authenticate a remote capability declaration.

## 4. Decision semantics

| Decision | Meaning | Typical condition |
|---|---|---|
| `positive` | Sufficient authoritative evidence supports the exact proposition. | Exact principal/material/scope/time conditions are satisfied. |
| `negative` | Sufficient authoritative evidence establishes that the exact proposition is not satisfied. | Authoritative complete evidence establishes revocation, mismatch or qualifying absence. |
| `indeterminate` | The proposition cannot be authoritatively resolved. | Evidence is incomplete, stale, unavailable, conflicting, non-authoritative, or historical coverage is insufficient. |
| `not-applicable` | The proposition does not apply under the evaluated scope/rule. | Applicable governance explicitly places the request outside the rule's domain. |

## 5. Processing failures and HTTP

A processing failure is not a semantic negative. Where HTTP is used, materially revised errors SHOULD use RFC 9457 Problem Details.

The reference `classifyCandidateHttpResponse` checks the status and media type
before interpreting a response body. Only a validated `200 application/json`
exchange is a semantic result. The declared non-200 statuses carry
`application/problem+json` with a matching `status`; a Problem cannot assert
`decision`, `authorized` or `recognized`. This helper checks the downstream
HTTP boundary, not transport authenticity or the full RFC 9457 vocabulary.

| HTTP | Situation | Semantic interpretation |
|---:|---|---|
| `200` | Semantic evaluation completed. | Inspect `decision`; 200 does not imply positive. |
| `400` | Malformed or contradictory request. | Processing failure; no semantic negative. |
| `406` | Required candidate version/profile/critical semantics cannot be negotiated. | Processing failure; MUST NOT silently retry as generic v2. |
| `409` | Mandatory profile/processing obligations conflict. | Processing failure/fail closed. |
| `422` | Request is syntactically valid but cannot be processed under declared critical semantics. | Processing failure with Problem Details; no semantic decision. An evaluated but unresolved proposition instead uses a `200` semantic `indeterminate` result. |
| `503` | Required authoritative evidence/service unavailable. | Transport/processing failure; MUST NOT become authoritative negative. |

Problem Details should expose a stable `type`, `title`, `status`, and bounded machine-readable extensions such as unsupported critical members or profiles. Human-readable `detail` is not a protocol decision field.

## 6. Negotiation

Before candidate evaluation, peers must establish support for the candidate processing contract/version, every required profile and its mandatory semantics, and every decision-critical context member. A peer that merely parses the JSON is not candidate-capable. Failed or ambiguous negotiation MUST NOT cause qualifiers to be removed or the request to be retried as generic v2.

## 7. Discovery and capabilities

Discovery answers **where and how to contact a capable endpoint**; it does not establish authorization, recognition or registry membership. A candidate capability document should identify service/registry identity, endpoint locations, supported versions/profiles/critical context, mandatory processing semantics and enough authority/freshness information to validate the assertion.

For `3.0-candidate`, the transport-independent capability document is expected to carry these negotiation-facing fields:

```json
{
  "type": "trqp-capability-v1",
  "service_id": "urn:trqp:registry:alpha",
  "publisher_id": "did:example:operator",
  "trqp_versions": ["3.0-candidate"],
  "processing_profiles": ["candidate-material-binding"],
  "processing_semantics": [
    "critical-context-fail-closed",
    "material-bound-evaluation",
    "decision-reason-classes"
  ],
  "supported_context": ["verification_material", "time"],
  "issued_at": "2026-09-13T00:00:00Z",
  "expires_at": "2026-09-15T00:00:00Z",
  "endpoints": [{"uri": "https://registry.example/trqp"}]
}
```

A candidate-version declaration without `processing_semantics` or `supported_context` is incomplete for negotiation and must not be supplemented from undocumented local defaults. The validated declaration is normalized directly into the negotiation peer contract: `processing_profiles` → candidate profiles, with `processing_semantics` and `supported_context` preserved. The repository includes experimental discovery evidence; core candidate semantics do not require one production discovery transport.

## 8. Agentic parameter interpretation

| Concept | API representation | Must not be inferred from |
|---|---|---|
| runtime agent | usually `entity_id` only when the agent itself is the semantic subject | endpoint URI or capability advertisement |
| represented principal | decision-critical `context` member/profile-defined field | runtime agent identity |
| authority/registry | `authority_id` | service endpoint |
| verification material | `context.verification_material` when material-qualified | principal identity |
| delegation evidence | decision-critical `context` member/profile-defined field | capability advertisement |
| action | `action` | delegation existence alone |
| resource | `resource` | action alone |

Changing any decision-critical delegation scope, action, resource, time, material or relationship state changes the proposition and requires re-evaluation.

## 9. Schema and conformance references

Executable candidate schemas remain under `development/verification-material/schemas/`; [`schemas/`](schemas/) is the stable public discovery surface. Normative semantics are governed by [`TRQP-V3.md`](TRQP-V3.md), and schema acceptance must never erase decision-critical semantics.

See also:

- [`README.md`](README.md) — v3 product entry point
- [`TRQP-V3.md`](TRQP-V3.md) — complete normative text
- [`guides/IMPLEMENTERS-GUIDE.md`](guides/IMPLEMENTERS-GUIDE.md) — implementation pipeline
- [`guides/AGENTIC-USAGE.md`](guides/AGENTIC-USAGE.md) — agentic usage
- [`guides/OPERATIONAL-GUIDANCE.md`](guides/OPERATIONAL-GUIDANCE.md) — operations
- [`conformance/REQUIREMENTS.md`](conformance/REQUIREMENTS.md) — stable requirement IDs
- [`conformance/INTEROPERABILITY.md`](conformance/INTEROPERABILITY.md) — conformance/interoperability
- [`conformance/TRACEABILITY.md`](conformance/TRACEABILITY.md) — requirement-to-evidence mapping
