# Migrating from approved TRQP v2 to downstream candidate v3

Status: informative downstream guide. Candidate v3 is not an adopted Trust Over IP specification.

## Executive migration rule

Candidate v3 is a semantic breaking change where a relying decision depends on context, verification material, evidence sufficiency, historical state, profiles or other dimensions that generic v2 processing may not understand. A candidate request MUST NOT be sent to a v2 processor under an assumption that syntactic acceptance means semantic compatibility.

## What remains stable

TRQP remains a read-oriented trust-registry query/evaluation protocol. Systems of record, registry update operations, agent messaging, delegation credentials, payment authorization and workflow orchestration remain outside core scope.

## Material changes

| Area | v2 baseline | Candidate v3 |
|---|---|---|
| proposition | authority/entity/action/resource oriented | exact bounded proposition may include material, time and critical context |
| result | authorization/recognition result | explicit positive / authoritative-negative / indeterminate / not-applicable semantics |
| absence | implementation-dependent risk | authoritative negative only from authoritative complete evidence |
| verification material | not first-class in approved request schemas | independently evaluated when decision-critical |
| history | limited explicit semantics | effective-dated evidence; current state not projected backward |
| unknown context | may be ignored under legacy extensibility | declared critical context cannot be silently ignored |
| profiles/version | legacy version handling | processing contract must establish required semantics before evaluation |
| discovery | endpoint concern | explicitly separated from authority/recognition; experimental binding remains non-core |
| recognition | direct query | explicit non-transitivity unless an authoritative propagation rule exists |
| errors | transport/application conventions | processing errors remain separate from semantic negative; HTTP binding should use Problem Details |

## Migration sequence

1. Inventory each relying decision and identify all decision-critical dimensions.
2. Classify existing v2 calls that are genuinely expressible without candidate semantics; those may remain v2.
3. For candidate-dependent calls, negotiate candidate version/profile/critical-context support before evaluation.
4. Do not downgrade a candidate-dependent call to generic v2.
5. Update consumers to process semantic decision class and reason, not HTTP success or record absence.
6. Preserve evidence/provenance sufficient for audit, historical reconstruction and redress.
7. Validate against the candidate conformance corpus before claiming candidate-v3 compatibility.

## Agentic systems

Autonomous participation does not change the migration rule. Agent identity, capability and externally supplied delegation evidence MUST NOT be collapsed into transaction authorization. An agent-dependent proposition should be migrated only when all decision-critical scope/action/resource/time/evidence dimensions can be preserved end to end.

## Compatibility claim

A product should claim only the processing level it has demonstrated. `v2 compatible`, `candidate-v3 parser`, and `candidate-v3 conformant` are materially different claims. Parsing candidate fields without enforcing their mandatory semantics is not candidate-v3 conformance.
## Bitemporal history

The optional `bitemporal-history` profile requires both `effective_at` and `evidence_as_of` as decision-critical request context. A single-time historical response must not be relabelled an as-known-at result. Historical evidence needs authoritative recording-time provenance and sufficient retained coverage; unsupported profile negotiation must fail closed.


## R03–R07 downstream candidate HTTP migration

This is an explicit **breaking change in the downstream candidate HTTP binding**, not a change to approved v2 or a declaration of upstream adoption.

1. Set `proposition_type` to `authorization` or direct `recognition` for every candidate HTTP request. A prior candidate request without a type MUST be upgraded explicitly; the processor MUST NOT infer its type solely from a possible `authorized` or `recognized` field.
2. Require `evaluated_proposition` in each candidate semantic HTTP response. The relying consumer MUST compare the entire returned request with the exact request it issued before interpreting `decision`. A response for another principal, authority, action, resource, context, profile, type, or time is not reusable.
3. Preserve public HTTP decision spellings `positive`, `negative`, `indeterminate`, and `not-applicable`; `negative` requires sufficient authoritative evidence. Development-model `authoritative-negative` is a legacy internal value requiring an explicit serializer; it is not an alternative accepted HTTP value.
4. Use HTTP `evaluation_time` for the determination time. The development `time_evaluated` field must be mapped explicitly; development `time_requested` does not automatically mean `effective_at`. Preserve `context.time` as context and never silently reinterpret it.
5. Profile extension reasons use `required-profile:reason-code` only under that required negotiated profile. Unrecognized decision-critical reason semantics are non-authoritative for a relying decision.
6. For bitemporal requests, retain `context.effective_at` and `context.evidence_as_of` as independent critical coordinates. Return matching coordinates; never infer historical knowledge from the processing timestamp.
7. Review confidentiality of `evaluated_proposition`, since it repeats request context. The reference candidate uses a complete echo for independently checkable binding; intermediaries and logs MUST protect the same sensitive context as the request. Privacy-preserving reference/digest alternatives require future negotiated binding semantics, including canonicalization, access and audit rules.

**Compatibility and evidence:** The development `response.schema.json` remains a legacy reference-model contract and may accept values that the public candidate HTTP contract rejects. The two are **not equivalent**. The reference-only `serializeDevelopmentResponse(request, legacy)` function in `development/verification-material/candidate-http-contract.js` provides a checked one-way mapping (`authoritative-negative`→`negative`, `time_evaluated`→`evaluation_time`), rejects unbound `time_requested` and cross-type booleans, and validates the resulting HTTP exchange before returning it. It does not endorse accepting legacy strings on the wire. The candidate HTTP exchange validator demonstrates bounded reliance-safe comparisons, but does not establish that every producer, serializer, or external consumer has been migrated. Full conformance requires producing public HTTP responses from the actual evaluator, running schema parity tests and independently assessing interoperability. Until that evidence exists, do not claim R03–R07 closed.
