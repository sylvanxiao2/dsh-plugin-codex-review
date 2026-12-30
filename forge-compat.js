// DSH 0.4 split the change-request methods of `ctx.forge` into associated
// sub-services (`forge:status`, `forge:actions`, `forge:code`, `forge:review`,
// `forge:discussion`). ReviewService, CheckFixService and DiscussionFixService
// are written against the flat 0.3 surface and have many unit tests using flat
// fake forges, so route them through this small facade instead of rewriting
// every call site and test double at once.
//
// The facade deliberately only exposes the methods those services actually
// use. In particular it does not invent `readCheckLogs` when the new forge has
// no such capability: CheckFixService already detects its absence and falls
// back to the gh CLI for check logs.

function freshSignal(signal) {
  return signal ?? new AbortController().signal;
}

function isObject(value) {
  return value !== null && typeof value === 'object';
}

/**
 * Build the flat forge surface used by the code-review services.
 * @param {object} source - `ctx.forge` from DSH 0.4 (or a flat forge from older versions/tests).
 * @returns {object} a flat facade, or `source` unchanged when it has no sub-services.
 */
export function createForgeCompat(source) {
  if (!isObject(source)) return source;
  const { status, actions, code, review, discussion } = source;
  const hasSubservices = [status, actions, code, review, discussion].some(isObject);
  if (!hasSubservices) return source;

  const facade = {};

  // Still provided directly by `ctx.forge` in DSH 0.4.
  for (const method of ['changeRequestFromUrl', 'changeRequestUrl']) {
    if (typeof source[method] === 'function') facade[method] = source[method].bind(source);
  }
  if (typeof source.readCheckLogs === 'function') facade.readCheckLogs = source.readCheckLogs.bind(source);

  if (isObject(status)) {
    if (typeof status.fetchChecks === 'function') {
      facade.fetchChecks = (ref, signal) => status.fetchChecks(ref, freshSignal(signal));
    }
    if (typeof status.expectChange === 'function') {
      // `expectChange` accepts an optional AbortSignal as its second argument.
      // Synthesize a fresh signal when omitted, like the other routes.
      facade.expectChange = (ref, signal, ...rest) => status.expectChange(ref, freshSignal(signal), ...rest);
    }
  }
  if (isObject(actions) && typeof actions.updateBranch === 'function') {
    facade.updateBranch = (ref, request, signal) => actions.updateBranch(ref, request, freshSignal(signal));
  }
  if (isObject(code) && typeof code.diff === 'function') {
    facade.diff = (ref, headSha, signal) => code.diff(ref, headSha, freshSignal(signal));
  }
  if (isObject(review) && typeof review.submit === 'function') {
    facade.submitReview = (ref, request, signal) => review.submit(ref, request, freshSignal(signal));
  }
  if (isObject(discussion) && typeof discussion.readDescription === 'function') {
    facade.readDescription = (ref, signal) => discussion.readDescription(ref, freshSignal(signal));
  }

  return facade;
}
