const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { getOtpHashSecret } = require('../controllers/flexibleAuthController');

function withEnvironment(values, callback) {
  const previous = {};
  for (const key of Object.keys(values)) {
    previous[key] = process.env[key];
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }

  try {
    return callback();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('prefers a configured OTP hash secret', () => {
  const secret = 'a'.repeat(32);
  withEnvironment(
    { OTP_HASH_SECRET: secret, JWT_SECRET: 'b'.repeat(32) },
    () => assert.equal(getOtpHashSecret(), secret),
  );
});

test('derives a dedicated OTP key from JWT_SECRET when needed', () => {
  const jwtSecret = 'c'.repeat(32);
  const expected = crypto
    .createHmac('sha256', jwtSecret)
    .update('MediRescue:otp-hash-key:v1')
    .digest();
  withEnvironment(
    { OTP_HASH_SECRET: undefined, JWT_SECRET: jwtSecret },
    () => assert.deepEqual(getOtpHashSecret(), expected),
  );
});

test('fails explicitly when neither configured secret is sufficiently long', () => {
  withEnvironment(
    { OTP_HASH_SECRET: undefined, JWT_SECRET: 'short' },
    () => assert.throws(
      getOtpHashSecret,
      (error) => error.statusCode === 503,
    ),
  );
});
