const test = require('node:test');
const assert = require('node:assert/strict');
const { requiresLoginOtp } = require('../controllers/flexibleAuthController');

test('requires a login OTP only for staff, hospital admins, and drivers', () => {
  for (const role of ['hospital_staff', 'hospital_admin', 'driver']) {
    assert.equal(requiresLoginOtp(role), true);
  }

  for (const role of ['patient', 'super_admin']) {
    assert.equal(requiresLoginOtp(role), false);
  }
});
