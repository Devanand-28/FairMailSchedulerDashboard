const { sendEmail } = require('../fakeEmailApi');

/**
 * Executes a claimed job by forwarding it to the fake email API.
 * Always passes idempotencyKey so retries never send duplicate emails.
 */
async function handleJob(job) {
  return sendEmail({
    payload: job.payload,
    type: job.type,
    idempotencyKey: job.idempotencyKey,
  });
}

module.exports = {
  handleJob,
};
