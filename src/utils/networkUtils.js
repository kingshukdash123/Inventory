/**
 * Network resilience and connectivity helpers
 */

export function isDeviceOnline() {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

export function assertOnline(actionDescription = 'perform this action') {
  if (!isDeviceOnline()) {
    throw new Error(`Internet connection is offline. Cannot ${actionDescription} without a stable network connection.`);
  }
}

/**
 * Wraps a promise with a timeout (default 15 seconds) to prevent infinite hanging during network drops
 */
export function withTimeout(promise, timeoutMs = 15000, timeoutErrorMsg = 'Network request timed out. Please verify your connection.') {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(timeoutErrorMsg)), timeoutMs)
    )
  ]);
}
