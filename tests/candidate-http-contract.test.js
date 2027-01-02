const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCandidateExchange, serializeDevelopmentResponse, classifyCandidateHttpResponse } = require('../development/verification-material/candidate-http-contract');
const base = {
  trqp_version: '3.0-candidate', proposition_type: 'authorization',
  entity_id: 'did:example:principal', authority_id: 'did:example:registry',
  action: 'issue', resource: 'credential:driver-license',
  context: { verification_material: 'urn:key:one' },
  critical_context: ['verification_material'], required_profiles: []
};
const makeResponse = (request = base, overrides = {}) => ({
  evaluated_proposition: request, decision: 'positive', reason: 'established',
  evaluation_time: '2026-12-25T00:00:00Z', authorized: true,
  evidence_state: 'sufficient', evidence: [], ...overrides
});
function ok(req = base, response = makeResponse(req), negotiation = {}) {
  return validateCandidateExchange(req, response, negotiation).valid;
}
test('typed exact authorization with sufficient evidence is accepted', () => assert.equal(ok(), true));
test('HTTP semantic result and processing Problem remain distinct', () => {
  const semantic = classifyCandidateHttpResponse(base, 200, 'application/json; charset=utf-8', makeResponse());
  assert.equal(semantic.kind, 'semantic-result');
  const problem = { type: 'about:blank', title: 'Authoritative source unavailable', status: 503 };
  assert.equal(classifyCandidateHttpResponse(base, 503, 'application/problem+json', problem).kind, 'processing-failure');
  assert.equal(classifyCandidateHttpResponse(base, 422, 'application/problem+json',
    { ...problem, status: 422 }).kind, 'processing-failure');
  assert.equal(classifyCandidateHttpResponse(base, 200, 'application/json',
    makeResponse(base, { decision:'indeterminate', reason:'evidence-incomplete',
      evidence_state:'incomplete', authorized:false })).kind, 'semantic-result');
  for (const [status, media, body] of [
    [503, 'application/json', makeResponse()],
    [200, 'application/problem+json', problem],
    [503, 'application/problem+json', { ...problem, status: 400 }],
    [503, 'application/problem+json', { ...problem, decision: 'negative' }],
    [422, 'application/json', makeResponse()],
    [200, 'application/json', { ...makeResponse(), evaluated_proposition: { ...base, entity_id: 'did:example:other' } }],
    [202, 'application/problem+json', problem]
  ]) assert.equal(classifyCandidateHttpResponse(base, status, media, body).valid, false);
});
test('canonical object-key ordering does not invalidate an exact bound proposition', () => {
  const reversed = Object.fromEntries(Object.entries(base).reverse());
  assert.equal(ok(base, makeResponse(base, { evaluated_proposition: reversed })), true);
});
test('recognition is a different proposition and cannot inherit authorization', () => {
  const recognition = { ...base, proposition_type: 'recognition' };
  assert.equal(ok(recognition, makeResponse(recognition)), false);
  assert.equal(ok(recognition, makeResponse(recognition, { authorized: undefined, recognized: true })), false);
  const { authorized, ...withoutAuthorization } = makeResponse(recognition);
  assert.equal(ok(recognition, { ...withoutAuthorization, recognized: true }), true);
});
test('cross-type boolean cannot turn a nonpositive response into recognition', () => {
  const recognition = { ...base, proposition_type: 'recognition' };
  const { authorized, ...response } = makeResponse(recognition, { decision: 'indeterminate', reason: 'evidence-incomplete', evidence_state: 'incomplete' });
  assert.equal(ok(recognition, { ...response, recognized: true }), false);
});
test('principal, authority, action, resource and material substitutions are rejected', () => {
  for (const change of [
    { entity_id: 'did:example:other' }, { authority_id: 'did:example:other' },
    { action: 'revoke' }, { resource: 'credential:other' },
    { context: { verification_material: 'urn:key:two' } }
  ]) assert.equal(ok({ ...base, ...change }, makeResponse(base)), false);
});
test('critical context and profile substitution are rejected', () => {
  assert.equal(ok({ ...base, context: { ...base.context, amount: 5000 }, critical_context: ['verification_material','amount'] }, makeResponse(base)), false);
  assert.equal(ok({ ...base, required_profiles: ['strict-audit'] }, makeResponse(base)), false);
});
test('unknown reason cannot authorize without negotiated extension', () => {
  assert.equal(ok(base, makeResponse(base, { reason: 'database-cache-miss' })), false);
  assert.equal(ok(base, makeResponse(base, { reason: 'strict-audit:evidence-accepted' })), false);
  const req = { ...base, required_profiles: ['strict-audit'] };
  assert.equal(ok(req, makeResponse(req, { reason: 'strict-audit:evidence-accepted' })), false);
  assert.equal(validateCandidateExchange(req, makeResponse(req, { reason: 'strict-audit:evidence-accepted' }),
    { verified_profiles: ['strict-audit'] }).valid, true);
});
test('insufficient evidence and contradictory decision boolean fail closed', () => {
  assert.equal(ok(base, makeResponse(base, { evidence_state: 'stale' })), false);
  assert.equal(ok(base, makeResponse(base, { decision: 'negative', authorized: true, reason: 'revoked' })), false);
  assert.equal(ok(base, makeResponse(base, { decision: 'indeterminate', authorized: true, reason: 'source-unavailable', evidence_state: 'unavailable' })), false);
  assert.equal(ok(base, makeResponse(base, { decision: 'positive', reason: 'evidence-stale', evidence_state: 'stale' })), false);
});
test('bitemporal evidence cutoff remains independent from effective time', () => {
  const req = { ...base, context: { effective_at: '2027-03-01T00:00:00Z', evidence_as_of: '2026-12-01T00:00:00Z' },
    critical_context: ['effective_at','evidence_as_of'], required_profiles: ['bitemporal-history'] };
  const result = makeResponse(req, { effective_at: req.context.effective_at, evidence_as_of: req.context.evidence_as_of, authorized: false, decision:'negative', reason:'revoked' });
  assert.equal(ok(req, result), false);
  assert.equal(ok(req, result, { verified_profiles: ['bitemporal-history'] }), true);
  assert.equal(ok(req, { ...result, evidence_as_of: '2027-04-01T00:00:00Z' }), false);
  assert.equal(ok(req, { ...result, effective_at: '2026-01-01T00:00:00Z' }), false);
  assert.equal(ok({ ...req, required_profiles: [] }, makeResponse(req)), false);
  assert.equal(ok({ ...req, critical_context: [] }, makeResponse(req)), false);
  assert.equal(ok({ ...req, context: { effective_at: req.context.effective_at } }, makeResponse(req)), false);
});
test('required profile and unfamiliar critical semantics require affirmative negotiation', () => {
  const profiled = { ...base, required_profiles: ['strict-audit'] };
  assert.equal(ok(profiled), false);
  assert.equal(ok(profiled, makeResponse(profiled), { verified_profiles: ['strict-audit'] }), true);
  const extended = { ...base, context: { ...base.context, amount: 5000 }, critical_context: ['verification_material', 'amount'] };
  assert.equal(ok(extended), false);
  assert.equal(ok(extended, makeResponse(extended), { supported_context: ['amount'] }), true);
  assert.equal(ok(extended, makeResponse(extended), { verified_profiles: ['strict-audit'] }), false);
});
test('context.time is preserved and not silently reinterpreted as effective_at', () => {
  const req = { ...base, context: { time: '2026-01-01T00:00:00Z' }, critical_context:['time'] };
  assert.equal(ok(req, makeResponse(req)), true);
  assert.equal(ok(req, { ...makeResponse(req), effective_at: req.context.time }), false);
});
test('malformed critical declarations fail closed without throwing', () => {
  for (const malformed of [42, {}, null, 'verification_material']) {
    assert.equal(ok({ ...base, critical_context: malformed }, makeResponse(base)), false);
  }
  const req = { ...base, context: { effective_at:'2027-01-01T00:00:00Z', evidence_as_of:'2026-01-01T00:00:00Z' }, required_profiles: {} };
  assert.equal(ok(req, makeResponse(req)), false);
});

test('missing binding, type or evaluation timestamp is rejected', () => {
  assert.equal(ok(base, makeResponse(base, { evaluated_proposition: undefined })), false);
  assert.equal(ok({ ...base, proposition_type: undefined }, makeResponse(base)), false);
  assert.equal(ok(base, makeResponse(base, { evaluation_time: undefined })), false);
});

test('HTTP consumer rejects impossible RFC 3339 calendar and clock values', () => {
  for (const bad of ['2026-02-30T00:00:00Z', '2025-02-29T00:00:00Z',
    '2026-12-25T24:00:00Z', '2026-12-25T00:60:00Z',
    '2026-12-25T00:00:60Z', '2026-12-25T00:00:00+24:00']) {
    assert.equal(classifyCandidateHttpResponse(base, 200, 'application/json',
      makeResponse(base, { evaluation_time: bad })).valid, false, bad);
    const request = { ...base, context: { time: bad }, critical_context: ['time'] };
    assert.equal(classifyCandidateHttpResponse(request, 200, 'application/json',
      makeResponse(request)).valid, false, bad);
  }
  const leap = '2024-02-29T23:59:59.123+05:30';
  const request = { ...base, context: { time: leap }, critical_context: ['time'] };
  assert.equal(classifyCandidateHttpResponse(request, 200, 'application/json',
    makeResponse(request, { evaluation_time: leap })).kind, 'semantic-result');
  const historical = { ...base, context: { effective_at: '2026-04-31T00:00:00Z', evidence_as_of: leap },
    critical_context: ['effective_at', 'evidence_as_of'], required_profiles: ['bitemporal-history'] };
  assert.equal(classifyCandidateHttpResponse(historical, 200, 'application/json',
    makeResponse(historical, { effective_at: historical.context.effective_at, evidence_as_of: leap }),
    { verified_profiles: ['bitemporal-history'] }).valid, false);
});

test('canonical consumer rejects legacy time aliases even alongside a valid timestamp', () => {
  for (const field of ['time_evaluated', 'time_requested']) {
    const response = makeResponse(base, { [field]: '2026-12-25T00:00:00Z' });
    assert.deepEqual(validateCandidateExchange(base, response).errors.includes('legacy-wire-time-alias'), true);
  }
});

test('legacy development values map explicitly to the canonical HTTP contract', () => {
  const legacy = {
    decision:'authoritative-negative', reason:'revoked',
    time_evaluated:'2026-12-25T00:00:00Z', evidence_state:'sufficient',
    authorized:false, evidence:[]
  };
  const wire = serializeDevelopmentResponse(base, legacy);
  assert.equal(wire.decision, 'negative');
  assert.equal(wire.evaluation_time, legacy.time_evaluated);
  assert.equal(Object.hasOwn(wire, 'time_evaluated'), false);
  assert.equal(Object.hasOwn(wire, 'time_requested'), false);
  assert.equal(ok(base, wire), true);
});
test('legacy response cannot infer recognition from an authorization flag', () => {
  const recognition = { ...base, proposition_type:'recognition' };
  const legacy = {
    decision:'positive', reason:'established', time_evaluated:'2026-12-25T00:00:00Z',
    evidence_state:'sufficient', authorized:true, evidence:[]
  };
  assert.throws(() => serializeDevelopmentResponse(recognition, legacy), /cross-type-authorization/);
});
test('development result with unknown reason or ambiguous time is not silently converted', () => {
  const legacy = {
    decision:'indeterminate', reason:'database-cache-miss', time_evaluated:'2026-12-25T00:00:00Z',
    evidence_state:'unknown', evidence:[]
  };
  assert.throws(() => serializeDevelopmentResponse(base, legacy), /unsupported-reason/);
  assert.throws(() => serializeDevelopmentResponse(base, { ...legacy, reason:'evidence-unknown',
    time_requested:'2026-01-01T00:00:00Z' }), /unbound legacy requested time/);
  assert.throws(() => serializeDevelopmentResponse(base, { ...legacy, reason:'evidence-unknown',
    evaluation_time:'2026-12-25T00:00:00Z' }), /ambiguous development/);
});

test('processing Problem never carries semantic-result fields, even when no decision member is present', () => {
  const problem = { type: 'about:blank', title: 'Source unavailable', status: 503 };
  const forbidden = ["decision","authorized","recognized","evaluated_proposition","evaluation_time","evidence_state","evidence","grounding","effective_at","evidence_as_of"];
  for (const field of forbidden) {
    const mixed = { ...problem, [field]: field === 'evidence' || field === 'grounding' ? [] : 'unexpected' };
    const checked = classifyCandidateHttpResponse(base, 503, 'application/problem+json', mixed);
    assert.equal(checked.valid, false, field);
    assert.deepEqual(checked.errors, ['processing-problem-mismatch'], field);
  }
  assert.equal(classifyCandidateHttpResponse(base, 503, 'application/problem+json',
    { ...problem, request_id: 'opaque-correlation', unsupported_profiles: ['profile-x'] }).kind,
    'processing-failure');
});
