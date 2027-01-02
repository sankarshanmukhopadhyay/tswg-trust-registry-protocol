'use strict';

// Downstream candidate HTTP exchange assurance. This is not the approved v2
// contract, a generic trust decision engine, or an upstream-adopted binding.
const TYPES = new Set(['authorization', 'recognition']);
const DECISIONS = new Set(['positive', 'negative', 'indeterminate', 'not-applicable']);
const INSUFFICIENT = new Set(['incomplete', 'stale', 'unavailable', 'non-authoritative', 'conflicting', 'unknown']);
const CORE_REASONS = Object.freeze({
  positive: new Set(['established', 'evidence-supports-proposition']),
  negative: new Set(['not-listed', 'revoked', 'expired', 'superseded', 'wrong-purpose', 'wrong-resource', 'material-mismatch']),
  indeterminate: new Set(['source-unavailable', 'source-non-authoritative', 'evidence-incomplete', 'evidence-stale', 'evidence-conflicting', 'evidence-unknown', 'historical-evidence-incomplete', 'unsupported-critical-context', 'required-profile-unsupported', 'profile-contract-unsatisfied']),
  'not-applicable': new Set(['outside-scope'])
});

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  }
  return value;
}
function same(a, b) { return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b)); }
function text(v) { return typeof v === 'string' && v.trim().length > 0; }
function datetime(v) {
  if (!text(v)) return false;
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(Z|[+-](\d\d):(\d\d))$/.exec(v);
  if (!match) return false;
  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = match;
  const y = Number(year), m = Number(month), d = Number(day);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return m >= 1 && m <= 12 && d >= 1 && d <= days[m] &&
    Number(hour) <= 23 && Number(minute) <= 59 && Number(second) <= 59 &&
    (offsetHour === undefined || (Number(offsetHour) <= 23 && Number(offsetMinute) <= 59)) &&
    !Number.isNaN(Date.parse(v));
}
function strings(v) { return Array.isArray(v) && v.every(text) && new Set(v).size === v.length; }

function validateCandidateExchange(request, response, negotiation = {}) {
  const errors = [];
  if (!request || typeof request !== 'object' || Array.isArray(request)) return { valid: false, errors: ['request-not-object'] };
  if (!response || typeof response !== 'object' || Array.isArray(response)) return { valid: false, errors: ['response-not-object'] };
  // A second timestamp vocabulary on the wire makes the determination time
  // ambiguous even when the canonical field is also present.
  if (Object.hasOwn(response, 'time_evaluated') || Object.hasOwn(response, 'time_requested')) errors.push('legacy-wire-time-alias');
  if (request.trqp_version !== '3.0-candidate') errors.push('unsupported-contract');
  if (!TYPES.has(request.proposition_type)) errors.push('missing-or-unsupported-proposition-type');
  for (const field of ['entity_id', 'authority_id', 'action', 'resource']) {
    if (!text(request[field])) errors.push('missing-proposition-field:' + field);
  }
  if (request.critical_context !== undefined && !strings(request.critical_context)) errors.push('malformed-critical-context');
  if (request.required_profiles !== undefined && !strings(request.required_profiles)) errors.push('malformed-required-profiles');
  const verifiedProfiles = Array.isArray(negotiation.verified_profiles) ? negotiation.verified_profiles : [];
  for (const profile of Array.isArray(request.required_profiles) ? request.required_profiles : []) {
    if (!verifiedProfiles.includes(profile)) errors.push('required-profile-unverified:' + profile);
  }
  // Core fields have defined reference semantics. Any other critical member
  // needs affirmative support from the caller's verified negotiation result.
  const coreContext = new Set(['verification_material', 'time', 'effective_at', 'evidence_as_of']);
  const supportedContext = Array.isArray(negotiation.supported_context) ? negotiation.supported_context : [];
  for (const key of Array.isArray(request.critical_context) ? request.critical_context : []) {
    if (!coreContext.has(key) && !supportedContext.includes(key)) errors.push('critical-context-unverified:' + key);
  }
  const context = request.context === undefined ? {} : request.context;
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    errors.push('malformed-context');
  } else {
    for (const key of Array.isArray(request.critical_context) ? request.critical_context : []) {
      if (!Object.hasOwn(context, key)) errors.push('missing-critical-context:' + key);
    }
    for (const field of ['time', 'effective_at', 'evidence_as_of']) {
      if (context[field] !== undefined && !datetime(context[field])) errors.push('invalid-context-time:' + field);
    }
    if (context.verification_material !== undefined && !text(context.verification_material)) errors.push('invalid-verification-material');
    if (context.verification_material !== undefined && !(Array.isArray(request.critical_context) && request.critical_context.includes('verification_material'))) errors.push('material-not-critical');
    const bitemporal = context.effective_at !== undefined || context.evidence_as_of !== undefined;
    if (bitemporal && (!datetime(context.effective_at) || !datetime(context.evidence_as_of) ||
      !(Array.isArray(request.critical_context) && request.critical_context.includes('effective_at')) ||
      !(Array.isArray(request.critical_context) && request.critical_context.includes('evidence_as_of')) ||
      !(Array.isArray(request.required_profiles) && request.required_profiles.includes('bitemporal-history')))) errors.push('bitemporal-contract-not-negotiated');
  }
  if (!same(response.evaluated_proposition, request)) errors.push('proposition-binding-mismatch');
  if (!DECISIONS.has(response.decision)) errors.push('unsupported-decision');
  if (!datetime(response.evaluation_time)) errors.push('missing-or-invalid-evaluation-time');
  if (!text(response.reason)) errors.push('missing-reason');
  else {
    const core = CORE_REASONS[response.decision];
    if (!core?.has(response.reason)) {
      // A namespaced reason is valid only under its explicitly required profile.
      const parts = response.reason.split(':');
      if (parts.length !== 2 || !text(parts[0]) || !/^[a-z][a-z0-9-]*$/.test(parts[1]) ||
          !(Array.isArray(request.required_profiles) && request.required_profiles.includes(parts[0])) ||
          !(Array.isArray(negotiation.verified_profiles) && negotiation.verified_profiles.includes(parts[0]))) errors.push('unsupported-reason');
    }
  }
  if (request.proposition_type === 'authorization' && Object.hasOwn(response, 'recognized')) errors.push('cross-type-recognition');
  if (request.proposition_type === 'recognition' && Object.hasOwn(response, 'authorized')) errors.push('cross-type-authorization');
  const key = request.proposition_type === 'authorization' ? 'authorized' : 'recognized';
  if (response.decision === 'positive' || response.decision === 'negative') {
    if (response[key] !== (response.decision === 'positive')) errors.push('decision-type-boolean-mismatch');
  } else if (response[key] === true) errors.push('nonpositive-boolean');
  if (response.decision === 'positive' || response.decision === 'negative' || response.decision === 'not-applicable') {
    if (response.evidence_state !== 'sufficient') errors.push('conclusive-without-sufficient-evidence');
  } else if (!INSUFFICIENT.has(response.evidence_state) && response.evidence_state !== 'sufficient') {
    errors.push('invalid-evidence-state');
  }
  const c = context && typeof context === 'object' && !Array.isArray(context) ? context : {};
  for (const field of ['effective_at', 'evidence_as_of']) {
    if (c[field] !== undefined && response[field] !== c[field]) errors.push('temporal-binding-mismatch:' + field);
    if (c[field] === undefined && response[field] !== undefined) errors.push('unrequested-temporal-claim:' + field);
  }
  // Evidence status and reason are orthogonal, but a known insufficiency
  // reason cannot claim sufficient evidence.
  const reasonStates = {'evidence-stale':'stale','evidence-incomplete':'incomplete',
    'source-unavailable':'unavailable','source-non-authoritative':'non-authoritative',
    'evidence-conflicting':'conflicting','evidence-unknown':'unknown'};
  if (Object.hasOwn(reasonStates, response.reason) && response.evidence_state !== reasonStates[response.reason]) errors.push('reason-evidence-state-mismatch');
  return { valid: errors.length === 0, errors };
}

const PROBLEM_STATUSES = new Set([400, 406, 409, 422, 503]);
// RFC 9457 extensions are permitted, but semantic-result members cannot
// make a processing failure appear to carry a second trust determination.
const RESERVED_SEMANTIC_PROBLEM_FIELDS = new Set(["decision","authorized","recognized","evaluated_proposition","evaluation_time","evidence_state","evidence","grounding","effective_at","evidence_as_of"]);
function classifyCandidateHttpResponse(request, status, contentType, body, negotiation = {}) {
  const media = typeof contentType === 'string' ? contentType.split(';', 1)[0].trim().toLowerCase() : '';
  if (status === 200) {
    if (media !== 'application/json') return { valid: false, kind: 'invalid-http-contract', errors: ['semantic-media-type-mismatch'] };
    const checked = validateCandidateExchange(request, body, negotiation);
    return checked.valid ? { valid: true, kind: 'semantic-result', response: body } :
      { valid: false, kind: 'invalid-http-contract', errors: checked.errors };
  }
  if (!PROBLEM_STATUSES.has(status) || media !== 'application/problem+json' ||
      !body || typeof body !== 'object' || Array.isArray(body) ||
      !text(body.type) || !text(body.title) || body.status !== status ||
      [...RESERVED_SEMANTIC_PROBLEM_FIELDS].some(field => Object.hasOwn(body, field))) {
    return { valid: false, kind: 'invalid-http-contract', errors: ['processing-problem-mismatch'] };
  }
  return { valid: true, kind: 'processing-failure', problem: body };
}

// Explicit boundary for the older development response model. This adapter is
// not an alternative HTTP parser and does not infer proposition identity.
function serializeDevelopmentResponse(request, legacy, negotiation = {}) {
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) throw new TypeError('invalid development response');
  if (legacy.evaluation_time !== undefined || legacy.evaluated_proposition !== undefined) {
    throw new TypeError('ambiguous development/wire representation');
  }
  const result = {
    evaluated_proposition: request,
    decision: legacy.decision === 'authoritative-negative' ? 'negative' : legacy.decision,
    reason: legacy.reason,
    evaluation_time: legacy.time_evaluated,
    evidence_state: legacy.evidence_state,
    evidence: legacy.evidence,
    ...(Object.hasOwn(legacy, 'authorized') ? { authorized: legacy.authorized } : {}),
    ...(Object.hasOwn(legacy, 'recognized') ? { recognized: legacy.recognized } : {}),
    ...(request?.context?.effective_at !== undefined ? { effective_at: request.context.effective_at } : {}),
    ...(request?.context?.evidence_as_of !== undefined ? { evidence_as_of: request.context.evidence_as_of } : {})
  };
  // Legacy time_requested is contextual and has no generally safe alias.
  // A separate request must carry its correct temporal meaning.
  if (legacy.time_requested !== undefined &&
      legacy.time_requested !== request?.context?.time &&
      legacy.time_requested !== request?.context?.effective_at) {
    throw new TypeError('unbound legacy requested time');
  }
  const checked = validateCandidateExchange(request, result, negotiation);
  if (!checked.valid) throw new TypeError('unmappable development response: ' + checked.errors.join(','));
  return Object.freeze(result);
}

module.exports = { validateCandidateExchange, serializeDevelopmentResponse, classifyCandidateHttpResponse };
