/**
 * Shared redaction for text that may leave the process or be persisted:
 * logs, error messages, state snapshots and public PR comments.
 *
 * This is defence in depth, not a guarantee: callers must still avoid sending
 * raw environment variables, command output or credentials anywhere.
 */

function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return String(text ?? '').replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');
}

export function redactSensitiveText(raw) {
  let text = stripAnsi(raw);
  // URL userinfo: keep scheme/host, remove credentials.
  text = text.replace(/([a-z][a-z0-9+.-]*:\/\/)([^\s/@:]+):([^\s/@]+)@/gi, '$1[REDACTED]@');
  text = text.replace(/([a-z][a-z0-9+.-]*:\/\/)([^\s/@]+)@/gi, '$1[REDACTED]@');
  // PEM private key blocks (including truncated output).
  text = text.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g, '[REDACTED_PRIVATE_KEY]');
  // Well-known token formats.
  text = text.replace(/\b(?:gh[pousr]_[A-Za-z0-9_]{10,}|github_pat_[A-Za-z0-9_]{10,}|glpat-[A-Za-z0-9_-]{10,}|(?:AKIA|ASIA)[A-Z0-9]{16}|sk-[A-Za-z0-9_-]{12,})\b/g, '[REDACTED_TOKEN]');
  // JWTs.
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_JWT]');
  // Authorization headers and key/value assignments.
  text = text.replace(/((?:authorization|proxy-authorization)\s*[:=]\s*)(?:(?:bearer|basic|token)\s+)?[^\s,;]+/gi, '$1[REDACTED]');
  text = text.replace(/\b(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[REDACTED]');
  text = text.replace(/\b((?:password|passwd|pwd|secret|client[_-]?secret|api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|token)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1[REDACTED]');
  // Query-string secrets (code, token, signature, key, password).
  text = text.replace(/([?&](?:access_token|refresh_token|id_token|token|code|signature|sig|key|api_key|password|secret)=)[^&\s#]+/gi, '$1[REDACTED]');
  return text;
}

function tailByBytes(text, maxBytes) {
  const value = String(text ?? '');
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) return value;
  if (Buffer.byteLength(value, 'utf8') <= maxBytes) return value;
  const buffer = Buffer.from(value, 'utf8');
  return buffer.subarray(buffer.length - maxBytes).toString('utf8').replace(/^\uFFFD+/, '');
}

export function sanitizeLogText(raw, maxBytes = 24 * 1024) {
  return tailByBytes(redactSensitiveText(raw).trim(), maxBytes);
}
