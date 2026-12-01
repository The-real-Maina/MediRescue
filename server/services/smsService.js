
const AfricasTalking = require('africastalking');

const username = process.env.AT_USERNAME;
const apiKey = process.env.AT_API_KEY;
const environment = process.env.AT_ENV || 'sandbox';

if (!['sandbox', 'production'].includes(environment)) {
  throw new Error("AT_ENV must be either 'sandbox' or 'production'.");
}

let sms;

function toKenyanInternationalPhone(phone) {
  const value = String(phone).trim().replace(/[\s()-]/g, '');

  if (/^07\d{8}$/.test(value) || /^01\d{8}$/.test(value)) {
    return '+254' + value.substring(1);
  }

  if (/^254\d{9}$/.test(value)) {
    return '+' + value;
  }

  if (/^\+254\d{9}$/.test(value)) {
    return value;
  }

  throw new Error(
    'Invalid Kenyan phone number. Use 0712345678 or +254712345678.'
  );
}

async function sendOtpSms(phone, code, expiresInMinutes = 5) {
  if (
    !username ||
    !apiKey ||
    apiKey === 'YOUR_ACTUAL_SANDBOX_API_KEY' ||
    apiKey === 'PASTE_YOUR_ACTUAL_SANDBOX_KEY_HERE'
  ) {
    const error = new Error(
      "Missing Africa's Talking credentials. Check AT_USERNAME and AT_API_KEY."
    );
    error.statusCode = 503;
    throw error;
  }
  if (environment === 'production' && username === 'sandbox') {
    const error = new Error(
      "Production SMS requires your Africa's Talking live username."
    );
    error.statusCode = 503;
    throw error;
  }

  const internationalPhone = toKenyanInternationalPhone(phone);

  const message =
    `Your MediRescue verification code is ${code}. ` +
    `It expires in ${expiresInMinutes} minutes. Do not share this code with anyone.`;

  const messageOptions = {
    to: [internationalPhone],
    message
  };
  if (process.env.AT_SENDER_ID) {
    messageOptions.from = process.env.AT_SENDER_ID;
  }
  if (environment === 'production' && !messageOptions.from) {
    const error = new Error('AT_SENDER_ID is required for production OTP delivery.');
    error.statusCode = 503;
    throw error;
  }

  if (!sms) {
    sms = AfricasTalking({ username, apiKey }).SMS;
  }
  return sms.send(messageOptions);
}

module.exports = { sendOtpSms };
