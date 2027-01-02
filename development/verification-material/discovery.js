'use strict';

const CAPABILITY_DOCUMENT_TYPE = 'trqp-capability-v1';
const CANDIDATE_VERSION = '3.0-candidate';

function uniqueStrings(value, { allowEmpty = false } = {}) {
  return Array.isArray(value)
    && (allowEmpty || value.length > 0)
    && value.every(v => typeof v === 'string' && v.length > 0)
    && new Set(value).size === value.length;
}

function parseTime(value) {
  if (typeof value !== 'string') return NaN;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!m) return NaN;
  const [,year,month,day,hour,minute,second,,oh,om] = m;
  const y=Number(year), mo=Number(month), d=Number(day);
  const leap=y%4===0 && (y%100!==0||y%400===0);
  const days=[0,31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  if(mo<1||mo>12||d<1||d>days[mo]||
      Number(hour)>23||Number(minute)>59||Number(second)>59||
      (oh!==undefined&&(Number(oh)>23||Number(om)>59))) return NaN;
  return Date.parse(value);
}

function validateCapabilityDocument(document, options = {}) {
  const now = options.now === undefined ? Date.now() : parseTime(options.now);
  if (!Number.isFinite(now)) return { valid: false, reason: 'invalid-discovery-clock' };
  // Parsing a claimed publisher identifier does not establish publisher authority.
  // Caller policy is mandatory before returning an admission-usable capability.
  const authorizedPublishers = options.authorized_publishers;
  if (!uniqueStrings(authorizedPublishers)) return { valid: false, reason: 'discovery-policy-incomplete' };

  if (!document || document.type !== CAPABILITY_DOCUMENT_TYPE) return { valid: false, reason: 'malformed-capability-document' };
  if (typeof document.service_id !== 'string' || !document.service_id) return { valid: false, reason: 'malformed-capability-document' };
  if (typeof document.publisher_id !== 'string' || !document.publisher_id) return { valid: false, reason: 'malformed-capability-document' };
  if (!uniqueStrings(document.trqp_versions) || !uniqueStrings(document.processing_profiles)) return { valid: false, reason: 'malformed-capability-document' };
  if (!Array.isArray(document.endpoints) || document.endpoints.length === 0 || document.endpoints.some(e => !e || typeof e.uri !== 'string' || !e.uri)) return { valid: false, reason: 'malformed-capability-document' };

  const candidateAdvertised = document.trqp_versions.includes(CANDIDATE_VERSION);
  if (candidateAdvertised) {
    if (!uniqueStrings(document.processing_semantics)) return { valid: false, reason: 'incomplete-candidate-capability' };
    if (!uniqueStrings(document.supported_context, { allowEmpty: true })) return { valid: false, reason: 'incomplete-candidate-capability' };
  } else {
    if (document.processing_semantics !== undefined && !uniqueStrings(document.processing_semantics, { allowEmpty: true })) return { valid: false, reason: 'malformed-capability-document' };
    if (document.supported_context !== undefined && !uniqueStrings(document.supported_context, { allowEmpty: true })) return { valid: false, reason: 'malformed-capability-document' };
  }

  const issued = parseTime(document.issued_at);
  const expires = parseTime(document.expires_at);
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || issued >= expires) return { valid: false, reason: 'malformed-capability-document' };
  if (issued > now) return { valid: false, reason: 'not-yet-valid-capability-metadata' };
  if (expires <= now) return { valid: false, reason: 'stale-capability-metadata' };
  if (!authorizedPublishers.includes(document.publisher_id)) return { valid: false, reason: 'unauthorized-capability-publisher' };

  return {
    valid: true,
    service_id: document.service_id,
    publisher_id: document.publisher_id,
    trqp_versions: [...document.trqp_versions],
    processing_profiles: [...document.processing_profiles],
    processing_semantics: [...(document.processing_semantics || [])],
    supported_context: [...(document.supported_context || [])],
    endpoints: document.endpoints.map(e => ({ ...e }))
  };
}

function reconcileCapabilityDocuments(documents, options = {}) {
  if (!Array.isArray(documents) || documents.length === 0) return { resolved: false, reason: 'capability-metadata-unavailable' };
  const validated = documents.map(document => ({ document, result: validateCapabilityDocument(document, options) }));
  const usable = validated.filter(item => item.result.valid);
  if (usable.length === 0) return { resolved: false, reason: validated[0].result.reason };

  const serviceIds = new Set(usable.map(item => item.result.service_id));
  if (serviceIds.size !== 1) return { resolved: false, reason: 'conflicting-capability-metadata' };

  const fingerprints = new Set(usable.map(item => JSON.stringify({
    versions: [...item.result.trqp_versions].sort(),
    profiles: [...item.result.processing_profiles].sort(),
    semantics: [...item.result.processing_semantics].sort(),
    context: [...item.result.supported_context].sort()
  })));
  if (fingerprints.size > 1) return { resolved: false, reason: 'conflicting-capability-metadata' };

  usable.sort((a, b) => parseTime(b.document.issued_at) - parseTime(a.document.issued_at));
  return { resolved: true, capability: usable[0].result };
}

function admitDiscoveredCapability(request, capabilityResult) {
  if (!capabilityResult || !capabilityResult.valid) return { admitted: false, reason: capabilityResult?.reason || 'capability-metadata-unavailable' };
  if (!request || typeof request.trqp_version !== 'string') return { admitted: false, reason: 'malformed-discovery-request' };

  const requiredProfiles = request.required_profiles || [];
  if (!Array.isArray(requiredProfiles) || requiredProfiles.some(p => typeof p !== 'string' || !p)) return { admitted: false, reason: 'malformed-discovery-request' };
  if (!capabilityResult.trqp_versions.includes(request.trqp_version)) return { admitted: false, reason: 'version-downgrade-rejected' };
  if (requiredProfiles.some(p => !capabilityResult.processing_profiles.includes(p))) return { admitted: false, reason: 'profile-downgrade-rejected' };

  return {
    admitted: true,
    service_id: capabilityResult.service_id,
    endpoints: capabilityResult.endpoints,
    note: 'discovery admission does not establish authorization, recognition, or registry authority'
  };
}

module.exports = {
  CAPABILITY_DOCUMENT_TYPE,
  CANDIDATE_VERSION,
  validateCapabilityDocument,
  reconcileCapabilityDocuments,
  admitDiscoveredCapability
};
