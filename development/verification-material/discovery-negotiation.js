'use strict';

const { validateCapabilityDocument } = require('./discovery');
const { negotiate } = require('./negotiation');
const { validateCandidateExchange } = require('./candidate-http-contract');

function normalizeDiscoveredCapability(capabilityResult) {
  if (!capabilityResult || !capabilityResult.valid) {
    return { valid: false, reason: capabilityResult?.reason || 'capability-metadata-unavailable' };
  }

  return {
    valid: true,
    service_id: capabilityResult.service_id,
    publisher_id: capabilityResult.publisher_id,
    endpoints: capabilityResult.endpoints.map(e => ({ ...e })),
    peer: {
      trqp_versions: [...capabilityResult.trqp_versions],
      candidate_profiles: [...capabilityResult.processing_profiles],
      processing_semantics: [...capabilityResult.processing_semantics],
      supported_context: [...capabilityResult.supported_context]
    }
  };
}

function negotiateDiscoveredCapability(request, capabilityResult) {
  const normalized = normalizeDiscoveredCapability(capabilityResult);
  if (!normalized.valid) {
    return {
      admitted: false,
      route: 'reject',
      decision: 'indeterminate',
      reason: normalized.reason
    };
  }

  const result = negotiate(request, normalized.peer);
  if (!result.admitted) return result;

  return {
    ...result,
    service_id: normalized.service_id,
    publisher_id: normalized.publisher_id,
    endpoints: normalized.endpoints,
    supported_context: [...normalized.peer.supported_context],
    note: 'validated discovery establishes a processing contract only; it does not establish authorization, recognition, or registry authority'
  };
}

// Reference composition only: the caller must authenticate how the capability
// document was obtained. An allowlist is local policy, not a signature check.
function validateDiscoveredReferenceExchange(document, request, response, options = {}) {
  if (!Array.isArray(options.authorized_publishers) || !options.authorized_publishers.length ||
      !options.now || !options.expected_service_id || !options.expected_endpoint) {
    return { valid: false, errors: ['discovery-policy-incomplete'] };
  }
  const admitted = validateAndNegotiateCapability(document, request, options);
  if (!admitted.admitted || admitted.route !== 'candidate') {
    return { valid: false, errors: ['candidate-negotiation-rejected:' + admitted.reason] };
  }
  if (admitted.service_id !== options.expected_service_id ||
      !admitted.endpoints.some(endpoint => endpoint.uri === options.expected_endpoint)) {
    return { valid: false, errors: ['discovery-target-mismatch'] };
  }
  return validateCandidateExchange(request, response, {
    verified_profiles: admitted.profiles,
    supported_context: admitted.supported_context
  });
}

function validateAndNegotiateCapability(document, request, options = {}) {
  return negotiateDiscoveredCapability(request, validateCapabilityDocument(document, options));
}

module.exports = {
  normalizeDiscoveredCapability,
  negotiateDiscoveredCapability,
  validateAndNegotiateCapability,
  validateDiscoveredReferenceExchange
};
