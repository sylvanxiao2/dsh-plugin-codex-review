// DSH 0.4 split the change-request methods of `ctx.forge` into associated
// sub-services (`forge:status`, `forge:actions`, `forge:code`, `forge:review`,
// `forge:discussion`). Services written against the flat 0.3 surface have many
// unit tests using flat fake forges, so they must be given this small facade
// instead of the raw `ctx.forge`; ReviewService and CheckFixService are wired
// that way. This avoids rewriting every call site and test double at once.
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

function hasSubserviceMethod(source, subserviceName, methodName) {
  const subservice = source[subserviceName];
  return isObject(subservice) && typeof subservice[methodName] === 'function';
}

function hasMethod(source, subserviceName, methodName, flatMethodName = methodName) {
  return hasSubserviceMethod(source, subserviceName, methodName)
    || typeof source[flatMethodName] === 'function';
}

function defineLazyMethod(facade, name, getter) {
  Object.defineProperty(facade, name, {
    configurable: true,
    enumerable: true,
    get: getter,
  });
}

function hasAnySubservice(source) {
  return [source.status, source.actions, source.code, source.review, source.discussion].some(isObject);
}

function hasFlatServiceMethods(source) {
  return ['fetchChecks', 'expectChange', 'updateBranch', 'diff', 'submitReview', 'readDescription']
    .some((method) => typeof source[method] === 'function');
}

/**
 * Build the flat forge surface used by the code-review services.
 * Sub-services are resolved lazily so the facade keeps working if they are
 * attached to `ctx.forge` after the plugin is applied.
 * @param {object} source - `ctx.forge` from DSH 0.4 (or a flat forge from older versions/tests).
 * @returns {object} a flat facade, or `source` unchanged for flat forges.
 */
export function createForgeCompat(source) {
  if (!isObject(source)) return source;
  // Preserve the old flat forge surface for DSH 0.3 hosts and test doubles.
  if (!hasAnySubservice(source) && hasFlatServiceMethods(source)) return source;

  const facade = {};

  // Still provided directly by `ctx.forge` in DSH 0.4.
  for (const method of ['changeRequestFromUrl', 'changeRequestUrl']) {
    defineLazyMethod(facade, method, () => {
      if (typeof source[method] !== 'function') return undefined;
      return (...args) => source[method](...args);
    });
  }

  defineLazyMethod(facade, 'readCheckLogs', () => {
    const findOwner = () => {
      const candidates = [source, source.status, source.actions, source.code, source.review, source.discussion];
      for (const candidate of candidates) {
        if (isObject(candidate) && typeof candidate.readCheckLogs === 'function') return candidate;
      }
      return undefined;
    };
    if (!findOwner()) return undefined;
    return (...args) => {
      const owner = findOwner();
      if (!owner) throw new TypeError('forge.readCheckLogs is not available');
      return owner.readCheckLogs(...args);
    };
  });

  defineLazyMethod(facade, 'fetchChecks', () => {
    if (!hasMethod(source, 'status', 'fetchChecks')) return undefined;
    return (ref, signal) => {
      const status = source.status;
      if (isObject(status) && typeof status.fetchChecks === 'function') {
        return status.fetchChecks(ref, freshSignal(signal));
      }
      return source.fetchChecks(ref, signal);
    };
  });

  defineLazyMethod(facade, 'expectChange', () => {
    if (!hasMethod(source, 'status', 'expectChange')) return undefined;
    return (ref, signal, ...rest) => {
      const status = source.status;
      if (isObject(status) && typeof status.expectChange === 'function') {
        // `expectChange` accepts an optional AbortSignal as its second argument.
        // Synthesize a fresh signal when omitted, like the other routes.
        return status.expectChange(ref, freshSignal(signal), ...rest);
      }
      return source.expectChange(ref, signal, ...rest);
    };
  });

  defineLazyMethod(facade, 'updateBranch', () => {
    if (!hasMethod(source, 'actions', 'updateBranch')) return undefined;
    return (ref, request, signal) => {
      const actions = source.actions;
      if (isObject(actions) && typeof actions.updateBranch === 'function') {
        return actions.updateBranch(ref, request, freshSignal(signal));
      }
      return source.updateBranch(ref, request, signal);
    };
  });

  defineLazyMethod(facade, 'diff', () => {
    if (!hasMethod(source, 'code', 'diff')) return undefined;
    return (ref, headSha, signal) => {
      const code = source.code;
      if (isObject(code) && typeof code.diff === 'function') {
        return code.diff(ref, headSha, freshSignal(signal));
      }
      return source.diff(ref, headSha, signal);
    };
  });

  defineLazyMethod(facade, 'submitReview', () => {
    if (!hasMethod(source, 'review', 'submit', 'submitReview')) return undefined;
    return (ref, request, signal) => {
      const review = source.review;
      if (isObject(review) && typeof review.submit === 'function') {
        return review.submit(ref, request, freshSignal(signal));
      }
      return source.submitReview(ref, request, signal);
    };
  });

  defineLazyMethod(facade, 'readDescription', () => {
    if (!hasMethod(source, 'discussion', 'readDescription')) return undefined;
    return (ref, signal) => {
      const discussion = source.discussion;
      if (isObject(discussion) && typeof discussion.readDescription === 'function') {
        return discussion.readDescription(ref, freshSignal(signal));
      }
      return source.readDescription(ref, signal);
    };
  });

  return facade;
}
