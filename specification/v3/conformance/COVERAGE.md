# TRQP v3 conformance coverage

Status: downstream conformance evidence.

This matrix links stable candidate requirement families to executable evidence. `covered` means repository-local machine-verifiable evidence exists; it does not imply upstream adoption or independent external interoperability.

| Requirement family | Primary evidence | Agentic stress | State |
|---|---|---|---|
| TRQP3-PROP-* | baseline/reference tests; material-bound evaluator | wrong principal/action/resource; false composition | covered |
| TRQP3-MAT-* | material-bound evaluation tests | identity/authority separation | covered |
| TRQP3-ACT-* | action-identifier helper + `tests/action-identifiers.test.js` | exact action purpose remains independent of material validity/identity | covered-local |
| TRQP3-CTX-* | critical-context/conformance tests | unsupported delegation context | covered |
| TRQP3-TIME-* | `tests/historical-evaluation.test.js`; effective-time/cutoff correction vectors; temporal schema fields | historical attribution and correction non-rewrite | covered-local; authoritative record completeness remains an external input |
| TRQP3-LIFE-* | lifecycle/historical tests | expiry, revocation, historical-before-revocation | covered |
| TRQP3-EVID-* | evidence/conformance tests | capability-only, stale/revoked evidence boundaries | covered |
| TRQP3-GROUND-* | response-grounding schema and historical tests | source/authority identity, temporal coverage, no result override | covered-local for shape; authentic authority and disclosure permission unverified |
| TRQP3-DEC-* | conformance vectors | non-positive delegated outcomes | covered |
| TRQP3-REQ-* | request/conformance vectors | malformed/critical conditions | covered |
| TRQP3-EVAL-* | reference-model suite | exact delegated proposition | covered |
| TRQP3-RESP-* | conformance vectors | audit binding | covered |
| TRQP3-NEG-* | negotiation/migration tests | no authority by weaker semantics | covered |
| TRQP3-BIND-* | binding/transport tests | endpoint identity separation | covered-local |
| TRQP3-TSP-* | TSP binding reference module + `tests/tsp-binding.test.js` | authenticated endpoint != semantic authority/authorization | covered-local; independent TSP/TRQP interop pending |
| TRQP3-DISC-* | S21-05 discovery + discovery→negotiation + differential tests | capability != authorization; incomplete capability contract cannot admit v3 | covered-local; external interop pending |
| TRQP3-PROF-* | profile/negotiation tests | component/profile composition | covered-local |
| TRQP3-REC-* | recognition tests | recognized delegator != delegate; non-transitivity | covered-local |
| TRQP3-ERR-* | conformance/error tests | processing failure != semantic negative | covered |
| TRQP3-SEC-* | negative corpus | delegation chain, downgrade, false composition | covered |
| TRQP3-PRIV-* | critical-context invariants | minimization cannot drop authority context | semantic coverage; dedicated privacy vector desirable |
| TRQP3-AUD-* | audit/provenance tests | runtime replacement preserves prior binding | covered-local |
| TRQP3-COMP-* | migration/differential tests | no implicit legacy semantics | covered |

## Action identifier coverage boundary

The `TRQP3-ACT-*` suite establishes repository-local semantics for exact action matching, canonical OID URN handling, and the rule that PKIX EKU purpose identifiers do not manufacture TRQP authorization. The suite does not redefine or independently validate the external PKIX vocabulary. External identifier ownership and meaning remain with the governing standard or profile.

## Publication-readiness interpretation

The current suite establishes broad downstream behavioural coverage. Publication readiness additionally requires automated assertion that every registered MUST is mapped, schema/example validation, documentation completion, and bounded external-interoperability disposition for critical discovery/recognition/binding behaviour.

Optional binding coverage is scoped to the binding-specific conformance target. A green repository-local TSP binding suite demonstrates internal semantic preservation; it does not establish interoperability with an independently implemented TSP stack.

## Agentic gate

`tests/v3-agentic-stress.test.js` exercises mandatory stress conditions without adding agent messaging or delegation-credential semantics to TRQP. The evaluator consumes external delegation evidence as decision-critical context and tests the registry proposition boundary.
