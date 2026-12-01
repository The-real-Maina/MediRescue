const test = require('node:test');
const assert = require('node:assert/strict');
const { requestPatientRegistrationOtp } = require('../controllers/flexibleAuthController');

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('patient registration requires exactly one contact method', async () => {
  const missingContact = createResponse();
  await requestPatientRegistrationOtp(
    { body: { name: 'Test Patient', password: 'password123' } },
    missingContact,
  );
  assert.equal(missingContact.statusCode, 400);
  assert.match(missingContact.body.error, /exactly one/i);

  const bothContacts = createResponse();
  await requestPatientRegistrationOtp(
    {
      body: {
        name: 'Test Patient',
        email: 'patient@example.com',
        phone: '0712345678',
        password: 'password123',
      },
    },
    bothContacts,
  );
  assert.equal(bothContacts.statusCode, 400);
  assert.match(bothContacts.body.error, /exactly one/i);
});
