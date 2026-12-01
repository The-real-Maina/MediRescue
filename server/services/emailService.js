async function sendOtpEmail(to, code) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    const error = new Error('Email delivery is not configured.');
    error.statusCode = 503;
    throw error;
  }

  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: 'Your MediRescue verification code',
        text: `Your MediRescue verification code is ${code}. It expires in 10 minutes. Do not share this code with anyone.`,
        html: `<p>Your MediRescue verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>This code expires in 10 minutes. Do not share it with anyone.</p>`,
      }),
    });
  } catch (cause) {
    const error = new Error('Email provider could not be reached.');
    error.cause = cause;
    error.statusCode = 502;
    throw error;
  }

  if (!response.ok) {
    const providerMessage = await response.text();
    console.error(
      'Email provider rejected OTP delivery:',
      response.status,
      providerMessage.slice(0, 500),
    );
    const error = new Error('Verification email could not be sent.');
    error.statusCode = 502;
    throw error;
  }

  return response.json();
}

module.exports = { sendOtpEmail };
