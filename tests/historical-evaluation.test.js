const assert = require('node:assert/strict');
const test = require('node:test');
const { HISTORICAL_DECISIONS, HISTORICAL_REASONS, HISTORICAL_STATES, evaluateHistoricalMaterial } = require('../development/verification-material/history');
const materialId = 'urn:sha256:c1';
function assertion(overrides = {}) { return { verification_material_id: materialId, state: HISTORICAL_STATES.VALID, effective_from: '2026-01-01T00:00:00Z', effective_until: '2026-09-01T00:00:00Z', source_id: 'ni:///sha-256;history-source', authoritative: true, complete_for_scope: true, evidence_digest: 'sha256:history-1', ...overrides }; }
test('later revocation MUST NOT be projected backwards over authoritative historical validity', () => { const assertions = [assertion(), assertion({ state: HISTORICAL_STATES.REVOKED, effective_from: '2026-09-01T00:00:00Z', effective_until: undefined, evidence_digest: 'sha256:history-2' })]; const june = evaluateHistoricalMaterial(materialId, assertions, '2026-06-01T00:00:00Z'); assert.equal(june.decision, HISTORICAL_DECISIONS.POSITIVE); assert.equal(june.historical_state, HISTORICAL_STATES.VALID); const september = evaluateHistoricalMaterial(materialId, assertions, '2026-09-02T00:00:00Z'); assert.equal(september.decision, HISTORICAL_DECISIONS.AUTHORITATIVE_NEGATIVE); assert.equal(september.historical_state, HISTORICAL_STATES.REVOKED); });
test('no covering historical evidence is indeterminate rather than reconstructed from current state', () => { const result = evaluateHistoricalMaterial(materialId, [assertion({ effective_from: '2026-09-01T00:00:00Z', effective_until: undefined, state: HISTORICAL_STATES.REVOKED })], '2026-06-01T00:00:00Z'); assert.equal(result.decision, HISTORICAL_DECISIONS.INDETERMINATE); assert.equal(result.reason, HISTORICAL_REASONS.NO_COVERING_EVIDENCE); });
test('conflicting authoritative historical assertions are indeterminate', () => { const result = evaluateHistoricalMaterial(materialId, [assertion(), assertion({ state: HISTORICAL_STATES.REVOKED, source_id: 'ni:///sha-256;conflicting-history-source', evidence_digest: 'sha256:conflict' })], '2026-06-01T00:00:00Z'); assert.equal(result.decision, HISTORICAL_DECISIONS.INDETERMINATE); assert.equal(result.reason, HISTORICAL_REASONS.CONFLICTING_EVIDENCE); });
test('non-authoritative historical evidence cannot establish past validity', () => { const result = evaluateHistoricalMaterial(materialId, [assertion({ authoritative: false })], '2026-06-01T00:00:00Z'); assert.equal(result.decision, HISTORICAL_DECISIONS.INDETERMINATE); assert.equal(result.reason, HISTORICAL_REASONS.NON_AUTHORITATIVE); });
test('incomplete historical evidence cannot establish past validity', () => { const result = evaluateHistoricalMaterial(materialId, [assertion({ complete_for_scope: false })], '2026-06-01T00:00:00Z'); assert.equal(result.decision, HISTORICAL_DECISIONS.INDETERMINATE); assert.equal(result.reason, HISTORICAL_REASONS.INCOMPLETE); });
test('rotation establishes different states at different historical times', () => { const before = assertion({ effective_until: '2026-04-01T00:00:00Z' }); const after = assertion({ state: HISTORICAL_STATES.SUPERSEDED, effective_from: '2026-04-01T00:00:00Z', effective_until: undefined, evidence_digest: 'sha256:c1-superseded' }); assert.equal(evaluateHistoricalMaterial(materialId, [before, after], '2026-03-15T00:00:00Z').historical_state, HISTORICAL_STATES.VALID); assert.equal(evaluateHistoricalMaterial(materialId, [before, after], '2026-04-15T00:00:00Z').historical_state, HISTORICAL_STATES.SUPERSEDED); });
test('sufficient historical not-applicable evidence retains a distinct semantic decision', () => {
  const input = assertion({ state: HISTORICAL_STATES.NOT_APPLICABLE, recorded_at: '2026-01-10T00:00:00Z' });
  const result = evaluateHistoricalMaterial(materialId, [input], '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z');
  assert.equal(result.decision, HISTORICAL_DECISIONS.NOT_APPLICABLE);
  assert.equal(result.reason, HISTORICAL_REASONS.STATE_NOT_APPLICABLE);
  assert.equal(result.historical_state, HISTORICAL_STATES.NOT_APPLICABLE);
  assert.notEqual(result.decision, HISTORICAL_DECISIONS.AUTHORITATIVE_NEGATIVE);
});

test('insufficient historical not-applicable evidence cannot establish applicability judgment', () => {
  for (const overrides of [{ authoritative: false }, { complete_for_scope: false }]) {
    const result = evaluateHistoricalMaterial(materialId, [assertion({
      state: HISTORICAL_STATES.NOT_APPLICABLE, recorded_at: '2026-01-10T00:00:00Z', ...overrides
    })], '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z');
    assert.equal(result.decision, HISTORICAL_DECISIONS.INDETERMINATE);
  }
});

test('historical not-applicable conflict and future-recorded assertion fail closed', () => {
  const inapplicable = assertion({ state: HISTORICAL_STATES.NOT_APPLICABLE, source_id: 'urn:history:na', recorded_at: '2026-01-10T00:00:00Z' });
  const valid = assertion({ source_id: 'urn:history:valid', recorded_at: '2026-01-10T00:00:00Z' });
  const conflict = evaluateHistoricalMaterial(materialId, [inapplicable, valid], '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z');
  assert.equal(conflict.decision, HISTORICAL_DECISIONS.INDETERMINATE);
  assert.equal(conflict.reason, HISTORICAL_REASONS.CONFLICTING_EVIDENCE);
  const notYetRecorded = evaluateHistoricalMaterial(materialId, [assertion({
    state: HISTORICAL_STATES.NOT_APPLICABLE, recorded_at: '2026-07-01T00:00:00Z'
  })], '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z');
  assert.equal(notYetRecorded.decision, HISTORICAL_DECISIONS.INDETERMINATE);
  assert.equal(notYetRecorded.reason, HISTORICAL_REASONS.NO_COVERING_EVIDENCE);
});

test('historical material result does not itself assert principal authorization or recognition', () => { const result = evaluateHistoricalMaterial(materialId, [assertion()], '2026-06-01T00:00:00Z'); assert.equal(Object.hasOwn(result, 'authorized'), false); assert.equal(Object.hasOwn(result, 'recognized'), false); });

const original = assertion({source_id:'urn:record:old', recorded_at:'2026-01-10T00:00:00Z', effective_until:undefined});
const correction = assertion({source_id:'urn:record:new', recorded_at:'2026-02-20T00:00:00Z', state:HISTORICAL_STATES.REVOKED, effective_until:undefined, supersedes_source_id:'urn:record:old'});
test('contemporary and retrospective evidence cutoffs produce distinct outcomes', () => {
  const assertions=[original,correction];
  assert.equal(evaluateHistoricalMaterial(materialId,assertions,'2026-01-15T00:00:00Z','2026-01-15T00:00:00Z').decision,HISTORICAL_DECISIONS.POSITIVE);
  assert.equal(evaluateHistoricalMaterial(materialId,assertions,'2026-01-15T00:00:00Z','2026-11-10T00:00:00Z').decision,HISTORICAL_DECISIONS.AUTHORITATIVE_NEGATIVE);
});
test('uncorrected retroactive conflict remains indeterminate', () => {
  assert.equal(evaluateHistoricalMaterial(materialId,[original,{...correction,supersedes_source_id:undefined}],'2026-01-15T00:00:00Z','2026-11-10T00:00:00Z').decision,HISTORICAL_DECISIONS.INDETERMINATE);
});
test('missing authoritative recording timestamp cannot establish as-known-at state', () => {
  assert.equal(evaluateHistoricalMaterial(materialId,[assertion()],'2026-01-15T00:00:00Z','2026-01-15T00:00:00Z').reason,HISTORICAL_REASONS.RECORDING_TIME_MISSING);
});
test('dangling supersession cannot establish retrospective revocation', () => {
  assert.equal(evaluateHistoricalMaterial(materialId,[correction],'2026-01-15T00:00:00Z','2026-11-10T00:00:00Z').reason,HISTORICAL_REASONS.INVALID_SUPERSESSION);
});
test('as-known-at cutoff is independent of future effective time for advance-recorded state', () => {
  const planned = assertion({
    source_id: 'urn:record:planned',
    recorded_at: '2026-01-10T00:00:00Z',
    effective_from: '2026-03-01T00:00:00Z',
    effective_until: undefined
  });
  const result = evaluateHistoricalMaterial(materialId, [planned], '2026-04-01T00:00:00Z', '2026-02-01T00:00:00Z');
  assert.equal(result.decision, HISTORICAL_DECISIONS.POSITIVE);
  assert.equal(result.evidence_as_of, '2026-02-01T00:00:00.000Z');
  assert.equal(result.evaluation_time, '2026-04-01T00:00:00.000Z');
});

test('future-recorded retroactive state must not override earlier evidence cutoff', () => {
  const early = assertion({
    source_id: 'urn:record:early',
    recorded_at: '2026-01-10T00:00:00Z',
    effective_from: '2026-03-01T00:00:00Z',
    effective_until: undefined
  });
  const retroactive = assertion({
    source_id: 'urn:record:retroactive',
    recorded_at: '2026-05-01T00:00:00Z',
    effective_from: '2026-03-01T00:00:00Z',
    effective_until: undefined,
    state: HISTORICAL_STATES.REVOKED,
    supersedes_source_id: 'urn:record:early'
  });
  const asKnown = evaluateHistoricalMaterial(materialId, [early, retroactive], '2026-04-01T00:00:00Z', '2026-02-01T00:00:00Z');
  const laterKnown = evaluateHistoricalMaterial(materialId, [early, retroactive], '2026-04-01T00:00:00Z', '2026-06-01T00:00:00Z');
  assert.equal(asKnown.decision, HISTORICAL_DECISIONS.POSITIVE);
  assert.equal(laterKnown.decision, HISTORICAL_DECISIONS.AUTHORITATIVE_NEGATIVE);
  assert.equal(laterKnown.historical_state, HISTORICAL_STATES.REVOKED);
});

test('missing as-known-at evidence remains indeterminate even for future effective time', () => {
  const laterRecorded = assertion({
    recorded_at: '2026-03-15T00:00:00Z',
    effective_from: '2026-04-01T00:00:00Z',
    effective_until: undefined
  });
  const result = evaluateHistoricalMaterial(materialId, [laterRecorded], '2026-05-01T00:00:00Z', '2026-02-01T00:00:00Z');
  assert.equal(result.decision, HISTORICAL_DECISIONS.INDETERMINATE);
  assert.equal(result.reason, HISTORICAL_REASONS.NO_COVERING_EVIDENCE);
});

// §6A: a correction must not silently suppress two distinct assertions sharing a source ID.
test('historical source-id collision cannot erase conflicting revocation evidence', () => {
  const first = assertion({ source_id: 'urn:record:old', recorded_at: '2026-01-10T00:00:00Z', effective_until: undefined });
  const conflicting = assertion({ source_id: 'urn:record:old', recorded_at: '2026-01-11T00:00:00Z', state: HISTORICAL_STATES.REVOKED, effective_until: undefined });
  const purportedCorrection = assertion({ source_id: 'urn:record:new', recorded_at: '2026-02-20T00:00:00Z', supersedes_source_id: 'urn:record:old', effective_until: undefined });
  const result = evaluateHistoricalMaterial(materialId, [first, conflicting, purportedCorrection], '2026-01-15T00:00:00Z', '2026-11-10T00:00:00Z');
  assert.equal(result.decision, HISTORICAL_DECISIONS.INDETERMINATE);
  assert.equal(result.reason, HISTORICAL_REASONS.AMBIGUOUS_SOURCE_ID);
  assert.equal(result.evidence.length, 3);
});

test('duplicate historical source IDs remain indeterminate without supersession', () => {
  const result = evaluateHistoricalMaterial(materialId, [
    assertion({ source_id: 'urn:record:duplicate', recorded_at: '2026-01-10T00:00:00Z' }),
    assertion({ source_id: 'urn:record:duplicate', recorded_at: '2026-01-11T00:00:00Z', state: HISTORICAL_STATES.REVOKED })
  ], '2026-01-15T00:00:00Z', '2026-11-10T00:00:00Z');
  assert.equal(result.decision, HISTORICAL_DECISIONS.INDETERMINATE);
  assert.equal(result.reason, HISTORICAL_REASONS.AMBIGUOUS_SOURCE_ID);
});

test('future-recorded duplicate does not change earlier as-known-at result', () => {
  const first = assertion({ source_id: 'urn:record:old', recorded_at: '2026-01-10T00:00:00Z' });
  const later = assertion({ source_id: 'urn:record:old', recorded_at: '2026-02-10T00:00:00Z', state: HISTORICAL_STATES.REVOKED });
  const result = evaluateHistoricalMaterial(materialId, [first, later], '2026-01-15T00:00:00Z', '2026-01-15T00:00:00Z');
  assert.equal(result.decision, HISTORICAL_DECISIONS.POSITIVE);
});

test('historical evaluator rejects impossible RFC3339 dates rather than normalizing them', () => {
  const bad = ['2026-02-30T00:00:00Z', '2025-02-29T00:00:00Z',
    '2026-04-31T00:00:00Z', '2026-12-25T24:00:00Z',
    '2026-12-25T00:60:00Z', '2026-12-25T00:00:60Z',
    '2026-12-25T00:00:00+24:00', '2026-12-25 00:00:00Z'];
  for (const invalid of bad) {
    assert.throws(() => evaluateHistoricalMaterial(materialId,
      [assertion({ effective_from: invalid })], '2026-06-01T00:00:00Z'),
      { name: 'TypeError' }, 'effective_from: ' + invalid);
    assert.throws(() => evaluateHistoricalMaterial(materialId,
      [assertion({ effective_until: invalid })], '2026-06-01T00:00:00Z'),
      { name: 'TypeError' }, 'effective_until: ' + invalid);
    assert.throws(() => evaluateHistoricalMaterial(materialId,
      [assertion({ recorded_at: invalid })], '2026-06-01T00:00:00Z', '2026-06-01T00:00:00Z'),
      { name: 'TypeError' }, 'recorded_at: ' + invalid);
    assert.throws(() => evaluateHistoricalMaterial(materialId,
      [assertion()], invalid), { name: 'TypeError' }, 'effective_at: ' + invalid);
    assert.throws(() => evaluateHistoricalMaterial(materialId,
      [assertion({ recorded_at: '2026-01-01T00:00:00Z' })], '2026-06-01T00:00:00Z', invalid),
      { name: 'TypeError' }, 'evidence_as_of: ' + invalid);
  }
});

test('historical evaluator preserves leap-day, offset and half-open interval boundaries', () => {
  const valid = assertion({ effective_from: '2024-02-29T00:00:00+05:30',
    effective_until: '2024-03-01T00:00:00+05:30', recorded_at: '2024-02-28T20:00:00Z' });
  assert.equal(evaluateHistoricalMaterial(materialId, [valid],
    '2024-02-29T00:00:00+05:30', '2024-02-28T20:00:00Z').decision, HISTORICAL_DECISIONS.POSITIVE);
  assert.equal(evaluateHistoricalMaterial(materialId, [valid],
    '2024-03-01T00:00:00+05:30', '2024-03-01T00:00:00Z').decision, HISTORICAL_DECISIONS.INDETERMINATE);
});

test('explicit invalid effective_until must not turn a bounded assertion into positive open-ended history', () => {
  for (const invalid of [null, '', false, 0]) {
    assert.throws(() => evaluateHistoricalMaterial(materialId, [
      assertion({ effective_until: invalid, recorded_at: '2026-01-10T00:00:00Z' })
    ], '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z'), {
      name: 'TypeError'
    }, 'effective_until=' + String(invalid));
  }
  const omitted = assertion({ effective_until: undefined, recorded_at: '2026-01-10T00:00:00Z' });
  assert.equal(evaluateHistoricalMaterial(materialId, [omitted],
    '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z').decision, HISTORICAL_DECISIONS.POSITIVE);
  const bounded = assertion({ recorded_at: '2026-01-10T00:00:00Z' });
  assert.equal(evaluateHistoricalMaterial(materialId, [bounded],
    '2026-09-01T00:00:00Z', '2026-10-01T00:00:00Z').decision, HISTORICAL_DECISIONS.INDETERMINATE);
});
