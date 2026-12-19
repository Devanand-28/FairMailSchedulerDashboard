// Fake Email API: simulates network delay (0.2s - 2s), ~20% random failure rate,
// per-second rate limiting (N emails/sec), and idempotency key tracking.

const DEFAULT_RATE_LIMIT = Number(process.env.EMAIL_API_RATE_LIMIT) || 5;
const DEFAULT_FAILURE_RATE =
  process.env.EMAIL_API_FAILURE_RATE !== undefined
    ? Number(process.env.EMAIL_API_FAILURE_RATE)
    : 0.2;

// Sliding 1-second window of recent send timestamps (in ms)
const recentSendTimestamps = [];

// Remember delivered idempotencyKeys so retries never send duplicate emails
const sentMessages = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getDelayMs(type) {
  // Always stays inside the PDF's 0.2s to 2.0s (200 - 2000 ms) range
  if (type === 'small') {
    return 200 + Math.floor(Math.random() * 300); // 200 - 499 ms
  }
  if (type === 'bulk') {
    return 1200 + Math.floor(Math.random() * 801); // 1200 - 2000 ms
  }
  return 200 + Math.floor(Math.random() * 1801); // 200 - 2000 ms
}

function checkRateLimit(maxPerSecond) {
  const now = Date.now();
  const windowStart = now - 1000;

  while (recentSendTimestamps.length > 0 && recentSendTimestamps[0] <= windowStart) {
    recentSendTimestamps.shift();
  }

  if (recentSendTimestamps.length >= maxPerSecond) {
    const oldest = recentSendTimestamps[0];
    const retryAfterMs = Math.max(50, oldest + 1000 - now);
    const err = new Error(`Rate limit exceeded (${maxPerSecond} emails/sec)`);
    err.code = 'RATE_LIMITED';
    err.retryAfterMs = retryAfterMs;
    throw err;
  }

  recentSendTimestamps.push(now);
}

/**
 * Simulates sending an email through an external provider.
 *
 * @param {object} options
 * @param {object} options.payload - Email data (to, subject, body, etc.)
 * @param {string} [options.type] - Job type ('small', 'bulk', or custom)
 * @param {string} [options.idempotencyKey] - Unique key to prevent duplicate sends
 * @param {number} [options.maxPerSecond] - Override rate limit (emails/sec)
 * @param {number} [options.failureRate] - Override random failure chance (0..1)
 * @returns {Promise<{ ok: boolean, messageId: string, durationMs: number, duplicate: boolean, idempotencyKey?: string }>}
 */
async function sendEmail({
  payload = {},
  type = 'default',
  idempotencyKey,
  maxPerSecond = DEFAULT_RATE_LIMIT,
  failureRate = DEFAULT_FAILURE_RATE,
} = {}) {
  // 1. Idempotency check: if already delivered, return cached result immediately
  if (idempotencyKey && sentMessages.has(idempotencyKey)) {
    const previous = sentMessages.get(idempotencyKey);
    return {
      ok: true,
      messageId: previous.messageId,
      durationMs: 0,
      duplicate: true,
      idempotencyKey,
    };
  }

  // 2. Rate limit check (sliding 1-second window)
  checkRateLimit(maxPerSecond);

  // 3. Simulate provider latency (200 - 2000 ms)
  const delayMs = getDelayMs(type);
  const start = Date.now();
  await sleep(delayMs);
  const durationMs = Date.now() - start;

  // 4. Simulate random transient failure (~20% by default)
  if (Math.random() < failureRate) {
    const err = new Error(
      `Fake email provider failed while sending to ${payload.to || 'unknown'}`
    );
    err.code = 'EMAIL_API_ERROR';
    err.durationMs = durationMs;
    throw err;
  }

  // 5. Success: save idempotencyKey and return fake message ID
  const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  if (idempotencyKey) {
    sentMessages.set(idempotencyKey, { messageId, sentAt: Date.now() });
  }

  return {
    ok: true,
    messageId,
    durationMs,
    duplicate: false,
    idempotencyKey,
  };
}

function resetFakeEmailApiState() {
  recentSendTimestamps.length = 0;
  sentMessages.clear();
}

module.exports = {
  sendEmail,
  resetFakeEmailApiState,
  DEFAULT_RATE_LIMIT,
  DEFAULT_FAILURE_RATE,
};
