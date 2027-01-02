const test = require('node:test');
const assert = require('node:assert/strict');
const { REQUIRED_SEMANTICS } = require('../development/verification-material/negotiation');
const { validateDiscoveredReferenceExchange } = require('../development/verification-material/discovery-negotiation');

const now = '2026-12-30T00:00:00Z';
const policy = { now, authorized_publishers: ['did:example:operator'],
  expected_service_id: 'urn:trqp:registry:alpha', expected_endpoint: 'https://one.example/trqp' };
const request = { trqp_version: '3.0-candidate', proposition_type: 'authorization',
  entity_id: 'did:example:alice', authority_id: 'did:example:registry',
  action: 'issue', resource: 'credential:licence',
  context: { verification_material: 'urn:key:one', amount: 5000 },
  critical_context: ['verification_material', 'amount'], required_profiles: ['strict-audit'] };
const capability = { type: 'trqp-capability-v1', service_id: policy.expected_service_id,
  publisher_id: 'did:example:operator', trqp_versions: ['2.0', '3.0-candidate'],
  processing_profiles: ['strict-audit'], processing_semantics: [...REQUIRED_SEMANTICS],
  supported_context: ['verification_material', 'amount'],
  issued_at: '2026-12-29T00:00:00Z', expires_at: '2026-12-31T00:00:00Z',
  endpoints: [{ uri: policy.expected_endpoint }] };
const response = { evaluated_proposition: request, decision: 'positive', reason: 'established',
  evaluation_time: now, evidence_state: 'sufficient', authorized: true, evidence: [] };
const check = (doc = capability, req = request, result = response, opts = policy) =>
  validateDiscoveredReferenceExchange(doc, req, result, opts);

test('validated discovery and candidate negotiation support the exact relying exchange', () => {
  assert.equal(check().valid, true);
});
test('publisher, freshness and expected service/endpoint fail closed', () => {
  assert.equal(check({ ...capability, publisher_id: 'did:example:attacker' }).valid, false);
  assert.equal(check({ ...capability, expires_at: now }).valid, false);
  assert.deepEqual(check(capability, request, response, { ...policy, authorized_publishers: [] }).errors,
    ['discovery-policy-incomplete']);
  assert.deepEqual(check(capability, request, response, { ...policy, expected_endpoint: 'https://attacker.example/trqp' }).errors,
    ['discovery-target-mismatch']);
});
test('unsupported profile, critical context and v2 downgrade cannot yield a positive', () => {
  assert.equal(check({ ...capability, processing_profiles: [] }).valid, false);
  assert.equal(check({ ...capability, supported_context: ['verification_material'] }).valid, false);
  assert.equal(check({ ...capability, trqp_versions: ['2.0'] }).valid, false);
});
test('cross-proposition substitution is refused after successful negotiation', () => {
  const other = { ...request, entity_id: 'did:example:bob' };
  assert.deepEqual(check(capability, request, { ...response, evaluated_proposition: other }).errors,
    ['proposition-binding-mismatch']);
});

test('discovery-to-relying path rejects future and impossible capability timestamps before interpreting a positive', () => {
  for (const changes of [
    { issued_at: '2026-12-31T00:00:00Z', expires_at: '2027-01-02T00:00:00Z' },
    { issued_at: '2026-02-30T00:00:00Z' },
    { expires_at: '2026-12-32T00:00:00Z' }
  ]) {
    const result = check({ ...capability, ...changes });
    assert.equal(result.valid, false);
    assert.equal(result.errors.some(x => x.startsWith('candidate-negotiation-rejected:')), true);
  }
  assert.deepEqual(check(capability, request, response, { ...policy, now: '2026-12-32T00:00:00Z' }).errors,
    ['candidate-negotiation-rejected:invalid-discovery-clock']);
});

test('an unconfigured publisher policy cannot turn a claimed capability into a relying-positive result', () => {
  for (const missing of [{ now }, { now, authorized_publishers: [] }]) {
    const result = check(capability, request, response, { ...missing,
      expected_service_id: policy.expected_service_id,
      expected_endpoint: policy.expected_endpoint });
    assert.deepEqual(result, { valid: false, errors: ['discovery-policy-incomplete'] });
  }
});
