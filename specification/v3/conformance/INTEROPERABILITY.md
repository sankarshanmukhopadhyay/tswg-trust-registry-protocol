# Candidate TRQP v3 Conformance and Interoperability Guide

Status: downstream assurance guidance.

## Claim levels

Use bounded claims:

- **candidate parser** — accepts candidate-shaped messages;
- **candidate processor** — implements candidate semantic processing obligations;
- **locally conformant** — passes the applicable repository conformance corpus;
- **differentially interoperable (local)** — independent local evaluators converge on shared vectors;
- **externally interoperable** — independently developed external implementation(s) reproduce the required outcomes.

Never represent local differential evidence as external interoperability.

## Minimum evidence

A conformance report should identify implementation/version, requirement IDs exercised, vector IDs/tests, result, environment, processing profiles, and evidence timestamp. Failures should be reproducible.

## Critical interoperability behaviours

Independent implementations should converge on: exact proposition binding; material mismatch/revocation; critical-context failure; evidence insufficiency; historical evaluation; decision classes; no legacy downgrade; discovery-not-authority; recognition non-transitivity; profile conflict; processing-error separation; and delegated-authority/false-composition stress cases where agentic use is claimed.

## External S21-05 packet

An external participant can implement the wire-shaped `trqp-capability-v1` semantic contract without importing repository code, then run the shared fresh/stale/unauthorized/version/profile/mandatory-semantics/critical-context/endpoint-movement/conflict/replay vectors. The participant should demonstrate that a validated capability declaration can feed candidate negotiation without hidden defaults or semantic widening, and that incomplete candidate capability metadata fails before evaluation. Record observable outcome only; implementation internals need not match.

## Promotion evidence

A normative promotion claim should link requirement → prose → schema (if applicable) → positive/negative vector → implementation result → independent interop evidence where required. Green CI is necessary repository evidence but is not itself normative consensus.
## Replay an independently supplied HTTP transcript

The repository provides `scripts/qualify-v3-http-transcript.py` to check a
captured candidate-v3 HTTP exchange against the **published standalone request,
response and Problem JSON Schemas** and the actual JavaScript relying consumer.
A transcript is a JSON object with `request`, `http_status`, `content_type`,
`body`, and optional caller-supplied `negotiation`. The input **must be
obtained independently** from the producer/consumer under assessment; the tool
does not contact a registry, authenticate the sender, or establish that an HTTP
exchange actually occurred.

Run `python scripts/qualify-v3-http-transcript.py exchange.json` from the
repository root, or `python scripts/qualify-v3-http-transcript.py --self-test`
for local positive/negative vectors. The report includes the raw input SHA-256,
the public-wire and relying-consumer result, and explicit
`publisher_authenticity: not-assessed` /
`independent_interoperability: not-established` boundaries. A valid 503
Problem is a **processing failure**, not a semantic negative.

An external evidence packet additionally requires the actual implementation
identity/version, deployment target, raw capture provenance, independent
reproduction operator, evaluation time, authenticated authority source,
configuration and processing-profile policy, public-schema version and
negative-vector outcomes. Verify those facts independently. Do **not** convert
a locally replayed or self-declared transcript into an external interop PASS,
even if both schema and consumer checks succeed.
