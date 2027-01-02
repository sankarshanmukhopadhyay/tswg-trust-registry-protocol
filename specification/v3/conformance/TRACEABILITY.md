# TRQP v3 candidate requirement-to-test traceability

**Status:** downstream conformance-control artifact. This register does not claim upstream adoption or independent interoperability.

The stable candidate requirement IDs are defined in [`REQUIREMENTS.md`](REQUIREMENTS.md). This register binds each requirement family to repository-local executable evidence and identifies external evidence boundaries.

| Requirement family | Candidate concern | Primary executable evidence | Status |
|---|---|---|---|
| `TRQP3-PROP-*` | exact bounded proposition | baseline, principal/material and exact-scope tests; agentic exact-scope vectors | covered-local |
| `TRQP3-MAT-*` | principal/material separation and exact material binding | material-bound evaluation and lifecycle tests | covered-local |
| `TRQP3-ACT-*` | globally scoped action identifiers; OID URNs; EKU/TRQP non-inference; no silent aliasing | `tests/action-identifiers.test.js`; `development/verification-material/action-identifiers.js`; action-identifier EKU example | covered-local; external vocabulary governance remains authoritative |
| `TRQP3-CTX-*` | decision-critical context | wire/schema compatibility and negotiation negative tests | covered-local |
| `TRQP3-TIME-*` | bitemporal effective/recording time, evidence cutoff and retroactive corrections | `tests/historical-evaluation.test.js`; `development/verification-material/history.js`; request/response schema temporal fields | covered-local; independently archived record completeness external |
| `TRQP3-LIFE-*` | revocation, expiry, supersession, historical evaluation | lifecycle and historical-evaluation tests; agentic historical vectors | covered-local |
| `TRQP3-EVID-*` | evidence authority/completeness/freshness/conflict | evidence-indeterminacy and conformance tests | covered-local |
| `TRQP3-GROUND-*` | optional bounded grounding without decision override or unauthorized disclosure | `tests/response-grounding.test.js`; `tests/response-grounding-history.test.js`; specific IDs and cases in `REQUIREMENTS.md` | covered-local for shape/temporal negatives; source authority and recipient permission are external |
| `TRQP3-DEC-*` | positive/negative/indeterminate/not-applicable | conformance vectors and evidence tests | covered-local |
| `TRQP3-REQ-*` | malformed/contradictory critical declarations | wire/schema and negotiation negative tests | covered-local |
| `TRQP3-EVAL-*` | exact evaluation and uncertainty preservation | executable reference-model tests | covered-local |
| `TRQP3-RESP-*` | semantic response interpretation | conformance and wire-compatibility tests | covered-local |
| `TRQP3-NEG-*` | candidate negotiation and no silent v2 fallback | negotiation/migration tests | covered-local |
| `TRQP3-BIND-*` | transport binding invariants | S21-09 transport/profile boundary tests | covered-local |
| `TRQP3-TSP-*` | optional TSP binding: VID/semantic separation, correlation, fail-closed context, transport-failure separation | `tests/tsp-binding.test.js`; `development/verification-material/tsp-binding.js`; binding schema/examples | covered-local; independent TSP/TRQP interop external |
| `TRQP3-DISC-*` | discovery distinct from authority; downgrade resistance; complete discovery→negotiation contract | S21-05 capability, well-known, discovery-negotiation and differential tests; `development/verification-material/discovery-negotiation.js` | covered-local; independent interop external |
| `TRQP3-PROF-*` | profiles strengthen core; conflicts fail closed | S21-09 profile composition and negotiation tests | covered-local |
| `TRQP3-REC-*` | recognition separation and non-transitivity | recognition/conformance tests; agentic non-transitivity vector | covered-local; positive propagation intentionally absent |
| `TRQP3-ERR-*` | processing/transport errors distinct from semantic negative | S21-09 transport tests; RFC 9457 boundary | covered-local |
| `TRQP3-SEC-*` | downgrade/replay/injection/substitution/scope broadening | adversarial negatives across conformance, S21 and agentic suites | covered-local |
| `TRQP3-PRIV-*` | minimization cannot broaden proposition | critical-context/minimization negatives | covered-local |
| `TRQP3-AUD-*` | reconstructable decision and agent replacement | agentic audit/replacement vectors; operational guidance | covered-local |
| `TRQP3-COMP-*` | explicit migration, no inferred compatibility | v2/candidate negotiation and migration tests | covered-local |

## R03–R07 candidate HTTP convergence evidence (bounded)

This table supplements family-level coverage. It **does not** change the canonical status of the older development reference JSON Schema or certify an independently interoperable wire contract.

| Finding | Requirement(s) | Executed consumer/contract path | Remaining assurance |
| --- | --- | --- | --- |
| R03 wire result and model mapping | `TRQP3-DEC-001`, `TRQP3-RESP-001` | `development/verification-material/candidate-http-contract.js`; `tests/candidate-http-contract.test.js` checked one-way legacy-to-HTTP serialization; `scripts/validate-v3-openapi.py` catches missing typed/bound members | Full production producer/consumer parity; explicit migration or retirement of legacy development response schema |
| R04 reason meaning and profile extension | `TRQP3-DEC-001`, `TRQP3-PROF-001` | Consumer tests reject unknown/unnegotiated extension reason and reason/evidence mismatch | Governed external reason registry/profile interop; verified negotiation provenance remains caller-supplied |
| R05 query kind | `TRQP3-PROP-001`, `TRQP3-REC-001` | Authorization/recognition substitution negative cases against exact typed request | Independent consumer interop |
| R06 response proposition binding | `TRQP3-PROP-001`, `TRQP3-RESP-001` | Consumer compares entire `evaluated_proposition` with issued request; tests subject, authority, action, resource, material, critical context and profile substitution | Authenticity/transport protection, privacy/minimization assessment for echoed request, independent verifier acceptance |
| R07 time coordinates | `TRQP3-TIME-001`–`006` | Separate `evaluation_time`, `context.time`, `effective_at` and `evidence_as_of` checks; adverse cutoff/alias tests | Historical record completeness and end-to-end #79 bitemporal behavior |

The candidate HTTP classifier in `development/verification-material/candidate-http-contract.js`
and its tests exercise R11's status/media/body boundary: 200 semantic response,
503 Problem, mismatched status, wrong media type, semantic fields embedded in a
Problem, and a substituted proposition. They do not exercise a deployed server.

**Status:** author-side reference evidence only. Passing CI is not upstream adoption, consumer interoperability or authorized closure of R03–R07.

The reference candidate consumer now rejects a required profile without
`verified_profiles` and unfamiliar critical context without `supported_context`
supplied by the caller's verified negotiation path. Tests cover both missing
support and affirmative support. Authentication and provenance of those inputs
remain outside this function and must be established by an integrating client.

`tests/candidate-discovery-exchange.test.js` now composes the existing capability
validation, candidate negotiation and exact relying consumer. It rejects stale
or disallowed publishers, unexpected service/endpoint, missing critical/profile
support, v2 fallback and substituted proposition. The local publisher allowlist
and expected target are explicit caller policy; the reference path does not
authenticate document transport, prove registry authority or test a deployed
producer. Those remain separate assurance requirements.

The reference exchange check (`python scripts/qualify-v3-http-exchange.py`) runs the
development response through the checked serializer, validates its JSON wire
representation against the public OpenAPI 3.1 schemas, and checks the relying
consumer. It also shows that a substituted proposition can be schema-valid
while the relying consumer rejects it; timestamp aliases are rejected at both
boundaries. This is repository-local reference integration, not an independently
implemented producer, HTTP deployment, or standalone JSON Schema package.

`python scripts/qualify-v3-http-loopback.py` uses a separate Python fixture
producer over a real loopback HTTP request/response, validates the packaged
request/response/Problem schemas, and sends the received status, media type and
body through the JavaScript relying consumer. It exercises positive, negative,
indeterminate, substituted proposition, unverified profile, impossible date,
legacy alias and 422 Problem/wrong-media cases. This is cross-language fixture
integration; the fixture does not establish registry authority, deployed
transport authenticity, evidence sufficiency or independent producer adoption.

`python scripts/validate-v3-examples.py` checks every worked JSON response
against the standalone public HTTP schema and its corresponding issued request,
then exercises the relying consumer. This rejects stale example member names,
unbound results and unnegotiated profile/context claims. The scripted
negotiation inputs and example evidence remain illustrative, not authentic
source or publisher assurance.

The standalone candidate HTTP JSON Schemas under `specification/v3/schemas/http-*.schema.json`
are generated from the OpenAPI components and checked for exact regeneration in CI.
They validate wire shape, including the retired timestamp aliases, but do not
prove that an echoed proposition matches the request or that negotiated authority
and evidence support a semantic decision. These remain relying-consumer duties.


A second local producer path in `scripts/qualify-v3-http-loopback.py` now evaluates
repository-controlled scoped authorization records rather than unconditionally
echoing a positive fixture. Over real loopback HTTP, a Python producer and
JavaScript relying consumer exercise exact entity/authority/action/resource/
verification-material binding, explicit revocation, conflicting and incomplete
sources, non-authoritative records, unsupported critical context and profile
processing errors. An unmatched scoped record yields `indeterminate`, never an
authoritative negative by absence. This strengthens local cross-language
producer/consumer evidence but **does not** establish an independently operated
registry, evidence authenticity, real deployment, historical completeness or
external organizational interoperability.

## Profile-scoped traceability rule

A profile-specific requirement family is additional to core TRQP conformance and MUST remain traceable to a profile specification, executable evidence, and any external semantic authority on which the profile relies. Repository-local tests can prove that TRQP preserves the identifier boundary; they cannot redefine the meaning of an externally governed OID or URI.

## Binding-scoped traceability rule

A binding-specific requirement family is additional to core TRQP conformance and MUST remain traceable to a binding specification, executable evidence, and an explicit external-interoperability boundary. Binding-local success MUST NOT be reported as independent interoperability with the external transport protocol.

## MUST accounting rule

The candidate readiness command now invokes the OpenAPI validator and guards
four safety-critical normative clauses (`TRQP3-PROP-001`, `CTX-001`, `LIFE-003`,
`EVID-002`) against loss of their BCP 14 strength. The original external review
verifier's combined malformed-OpenAPI and MUST-to-MAY mutation is rejected by
this gate. This is bounded mutation coverage, not a complete prose-to-test
proof for every normative obligation.

A candidate MUST is accounted for only when it is represented by a stable requirement ID, has a normative prose location, has schema/wire disposition where applicable, and has positive/negative executable evidence or an explicit non-machine-testable rationale.

No requirement family above may remain `unmapped` in a publication-ready candidate. Independent external interoperability is not substituted with repository-local evidence and remains explicitly bounded.

## SHOULD accounting rule

Candidate SHOULD statements fall into two classes:

1. **Interoperability-affecting SHOULD** — must receive a stable requirement ID and executable evidence before publication readiness.
2. **Operational/governance SHOULD** — may be accounted for by an explicit rationale and guidance location when a deterministic protocol test would be artificial or misleading.

Automated validation MUST fail if an interoperability-affecting SHOULD is present only as prose without a traceable disposition.

## External evidence boundary

Repository-local differential tests demonstrate internal consistency between independently structured local paths; they are not independent organizational interoperability. The latter remains an explicit external evidence path and MUST NOT be represented as green merely because local CI succeeds.

## Processing Problem / semantic-result exclusion (candidate HTTP qualification)

The public candidate HTTP `Problem` contract permits RFC 9457-style problem
extensions, but reserves semantic-result members (`decision`, `authorized`, `recognized`, `evaluated_proposition`, `evaluation_time`, `evidence_state`, `evidence`, `grounding`, `effective_at`, `evidence_as_of`).
A non-200 processing failure carrying these members is rejected by the OpenAPI-derived
standalone JSON Schema and by the actual JavaScript relying consumer. The loopback
HTTP test exercises both validators and confirms ordinary opaque Problem extensions
remain usable. This qualifies the local `TRQP3-ERR-001` and `TRQP3-DEC-002`
boundary; it does not authenticate an external producer or supply a semantic decision.

## Publisher policy prerequisite for candidate discovery admission

The reference capability validator and its separately structured local
differential implementation require a non-empty, explicitly supplied
`authorized_publishers` policy before returning an admission-usable
capability result. An omitted, empty or malformed publisher policy cannot
be interpreted as unrestricted trust. The discovery → negotiation and
relying-consumer paths test this boundary. This is **local caller policy**,
not cryptographic authentication of the capability response or independent
establishment of registry authority. These remain deployment and external
interoperability evidence obligations under `TRQP3-DISC-001`–`003`.
