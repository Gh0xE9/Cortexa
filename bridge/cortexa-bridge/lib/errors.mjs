export class BridgeError extends Error {
  constructor(message, code = '') {
    super(message);
    this.name = 'BridgeError';
    if (code) this.code = code;
  }
}

export function abortError(message = 'Turn aborted') {
  return new DOMException(message, 'AbortError');
}

export function isAbortError(error) {
  return Boolean(error && error.name === 'AbortError');
}
