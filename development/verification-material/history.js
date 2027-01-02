'use strict';

const HISTORICAL_DECISIONS = Object.freeze({
  POSITIVE: 'positive',
  AUTHORITATIVE_NEGATIVE: 'authoritative-negative',
  NOT_APPLICABLE: 'not-applicable',
  INDETERMINATE: 'indeterminate'
});

const HISTORICAL_REASONS = Object.freeze({
  STATE_ESTABLISHED: 'historical-state-established',
  STATE_NEGATIVE: 'historical-state-negative',
  STATE_NOT_APPLICABLE: 'historical-state-not-applicable',
  NO_COVERING_EVIDENCE: 'no-covering-historical-evidence',
  CONFLICTING_EVIDENCE: 'conflicting-historical-evidence',
  NON_AUTHORITATIVE: 'historical-source-non-authoritative',
  INCOMPLETE: 'historical-source-incomplete',
  RECORDING_TIME_MISSING: 'historical-recording-time-missing',
  INVALID_SUPERSESSION: 'historical-supersession-invalid',
  AMBIGUOUS_SOURCE_ID: 'historical-source-id-ambiguous'
});

const HISTORICAL_STATES = Object.freeze({
  VALID: 'valid',
  REVOKED: 'revoked',
  EXPIRED: 'expired',
  SUPERSEDED: 'superseded',
  NOT_APPLICABLE: 'not-applicable'
});

function parseTime(value, field) {
  // Date.parse normalizes impossible dates. Do not silently shift historical instants.
  const match = typeof value === 'string' &&
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) throw new TypeError(field + ' must be an RFC3339 date-time string');
  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = match;
  const y = Number(year), m = Number(month), d = Number(day);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 31, 30, 31];
  if (m < 1 || m > 12 || d < 1 || d > days[m] ||
      Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59 ||
      (offsetHour !== undefined && (Number(offsetHour) > 23 || Number(offsetMinute) > 59))) {
    throw new TypeError(field + ' must be an RFC3339 date-time string');
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new TypeError(field + ' must be an RFC3339 date-time string');
  return parsed;
}

function createHistoricalAssertion(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('historical assertion must be an object');
  if (!Object.values(HISTORICAL_STATES).includes(input.state)) throw new TypeError(`unsupported historical state: ${input.state}`);
  const from = parseTime(input.effective_from, 'effective_from');
  const recorded = input.recorded_at === undefined ? undefined : parseTime(input.recorded_at, 'recorded_at');
  // Omission means open-ended. An explicit malformed endpoint does not.
  const until = Object.hasOwn(input, 'effective_until') && input.effective_until !== undefined
    ? parseTime(input.effective_until, 'effective_until') : undefined;
  if (until && until <= from) throw new TypeError('effective_until must be later than effective_from');
  return Object.freeze({
    verification_material_id: input.verification_material_id,
    state: input.state,
    effective_from: from.toISOString(),
    ...(until ? { effective_until: until.toISOString() } : {}),
    source_id: input.source_id,
    ...(recorded ? { recorded_at: recorded.toISOString() } : {}),
    ...(input.supersedes_source_id ? { supersedes_source_id: input.supersedes_source_id } : {}),
    authoritative: input.authoritative === true,
    complete_for_scope: input.complete_for_scope === true,
    ...(input.evidence_digest ? { evidence_digest: input.evidence_digest } : {})
  });
}

function covers(assertion, at) {
  const t = parseTime(at, 'evaluation_time');
  const from = new Date(assertion.effective_from);
  const until = assertion.effective_until ? new Date(assertion.effective_until) : undefined;
  return t >= from && (!until || t < until);
}

function evaluateHistoricalMaterial(materialId, assertions, at, evidenceAsOf) {
  if (typeof materialId !== 'string' || materialId.trim() === '') throw new TypeError('verification_material_id must be a non-empty string');
  if (!Array.isArray(assertions)) throw new TypeError('assertions must be an array');
  const evaluation = parseTime(at, 'evaluation_time');
  const normalized = assertions.map(createHistoricalAssertion).filter((entry) => entry.verification_material_id === materialId);
  const cutoff = evidenceAsOf === undefined ? undefined : parseTime(evidenceAsOf, 'evidence_as_of');
  const relevant = normalized.filter((entry) => covers(entry, evaluation.toISOString()));
  if (cutoff && relevant.some((entry) => !entry.recorded_at)) {
    return result(HISTORICAL_DECISIONS.INDETERMINATE, HISTORICAL_REASONS.RECORDING_TIME_MISSING, materialId, evaluation, [], undefined, cutoff);
  }
  const eligible = cutoff ? relevant.filter((entry) => new Date(entry.recorded_at) <= cutoff) : relevant;
  // A supersession target must identify exactly one eligible assertion.
  // Otherwise a source-id collision could silently erase conflicting history.
  const sourceIds = eligible.map((entry) => entry.source_id);
  if (sourceIds.some((id, index) => typeof id !== 'string' || id.trim() === '' || sourceIds.indexOf(id) !== index)) {
    return result(HISTORICAL_DECISIONS.INDETERMINATE, HISTORICAL_REASONS.AMBIGUOUS_SOURCE_ID, materialId, evaluation, eligible, undefined, cutoff);
  }
  const superseded = new Set();
  for (const entry of eligible) {
    if (!entry.supersedes_source_id) continue;
    const prior = eligible.find((candidate) => candidate !== entry && candidate.source_id === entry.supersedes_source_id);
    if (!prior || !entry.recorded_at || !prior.recorded_at || new Date(prior.recorded_at) >= new Date(entry.recorded_at) || !entry.authoritative || !prior.authoritative) {
      return result(HISTORICAL_DECISIONS.INDETERMINATE, HISTORICAL_REASONS.INVALID_SUPERSESSION, materialId, evaluation, eligible, undefined, cutoff);
    }
    superseded.add(prior.source_id);
  }
  const covering = eligible.filter((entry) => !superseded.has(entry.source_id));

  if (covering.length === 0) return result(HISTORICAL_DECISIONS.INDETERMINATE, HISTORICAL_REASONS.NO_COVERING_EVIDENCE, materialId, evaluation, [], undefined, cutoff);
  if (covering.some((entry) => !entry.authoritative)) return result(HISTORICAL_DECISIONS.INDETERMINATE, HISTORICAL_REASONS.NON_AUTHORITATIVE, materialId, evaluation, covering, undefined, cutoff);
  if (covering.some((entry) => !entry.complete_for_scope)) return result(HISTORICAL_DECISIONS.INDETERMINATE, HISTORICAL_REASONS.INCOMPLETE, materialId, evaluation, covering, undefined, cutoff);

  const states = [...new Set(covering.map((entry) => entry.state))];
  if (states.length !== 1) return result(HISTORICAL_DECISIONS.INDETERMINATE, HISTORICAL_REASONS.CONFLICTING_EVIDENCE, materialId, evaluation, covering, undefined, cutoff);

  if (states[0] === HISTORICAL_STATES.VALID) {
    return result(HISTORICAL_DECISIONS.POSITIVE, HISTORICAL_REASONS.STATE_ESTABLISHED, materialId, evaluation, covering, states[0], cutoff);
  }
  if (states[0] === HISTORICAL_STATES.NOT_APPLICABLE) {
    return result(HISTORICAL_DECISIONS.NOT_APPLICABLE, HISTORICAL_REASONS.STATE_NOT_APPLICABLE, materialId, evaluation, covering, states[0], cutoff);
  }
  return result(HISTORICAL_DECISIONS.AUTHORITATIVE_NEGATIVE, HISTORICAL_REASONS.STATE_NEGATIVE, materialId, evaluation, covering, states[0], cutoff);
}

function result(decision, reason, materialId, evaluation, evidence, state, cutoff) {
  return Object.freeze({
    verification_material_id: materialId,
    evaluation_time: evaluation.toISOString(),
    ...(cutoff ? { evidence_as_of: cutoff.toISOString() } : {}),
    decision,
    reason,
    ...(state ? { historical_state: state } : {}),
    evidence: Object.freeze(evidence)
  });
}

module.exports = {
  HISTORICAL_DECISIONS,
  HISTORICAL_REASONS,
  HISTORICAL_STATES,
  createHistoricalAssertion,
  evaluateHistoricalMaterial
};
