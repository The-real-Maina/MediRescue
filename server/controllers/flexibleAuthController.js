const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const pool = require('../config/db');
const { sendOtpEmail } = require('../services/emailService');
const { sendOtpSms } = require('../services/smsService');
const { normalizeKenyanPhone, phoneVariants } = require('../utils/phone');

const OTP_EXPIRY_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_REQUESTS = 3;
const OTP_COOLDOWN_SECONDS = 60;

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }
  return email;
}

function hashOtp(code) {
  const secret = process.env.OTP_HASH_SECRET;
  if (!secret || secret.length < 32) {
    const error = new Error('OTP hashing is not configured.');
    error.statusCode = 503;
    throw error;
  }
  return crypto.createHmac('sha256', secret).update(code).digest('hex');
}

function hashDestination(channel, destination) {
  const secret = process.env.OTP_HASH_SECRET;
  if (!secret || secret.length < 32) {
    const error = new Error('OTP hashing is not configured.');
    error.statusCode = 503;
    throw error;
  }
  return crypto
    .createHmac('sha256', secret)
    .update(`${channel}:${destination}`)
    .digest('hex');
}

function otpMatches(code, storedHash) {
  const actual = Buffer.from(hashOtp(code), 'hex');
  const expected = Buffer.from(String(storedHash || ''), 'hex');
  return actual.length === expected.length &&
    crypto.timingSafeEqual(actual, expected);
}

function createCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function signInResponse(user, role) {
  const hospitalId = ['patient', 'super_admin'].includes(role)
    ? null
    : user.hospital_id;
  const token = jwt.sign(
    { id: user.id, role, hospital_id: hospitalId },
    process.env.JWT_SECRET,
    { expiresIn: '8h' },
  );

  return {
    message: 'Login successful',
    token,
    user: {
      id: user.id,
      name: user.name,
      role,
      hospital_id: hospitalId,
      email: user.email ?? null,
      phone: user.phone ?? null,
      two_factor_enabled: user.two_factor_enabled ?? false,
      must_change_password: Number(user.must_change_password) === 1,
    },
  };
}

function allowedRole(role) {
  return [
    'patient',
    'hospital_staff',
    'hospital_admin',
    'driver',
    'super_admin',
  ].includes(role);
}

async function findPatientByIdentifier(identifier) {
  const email = normalizeEmail(identifier);
  if (email) {
    const [rows] = await pool.query(
      'SELECT * FROM patient WHERE LOWER(TRIM(email)) = ? LIMIT 2',
      [email],
    );
    if (rows.length > 1) throw new Error('Multiple accounts use this email.');
    return rows[0] || null;
  }

  const variants = phoneVariants(identifier);
  if (!variants.length) return null;
  const [rows] = await pool.query(
    `SELECT * FROM patient
      WHERE phone IN (${variants.map(() => '?').join(', ')})
      LIMIT 2`,
    variants,
  );
  if (rows.length > 1) throw new Error('Multiple accounts use this phone.');
  return rows[0] || null;
}

async function getAccount(accountType, accountId, role, connection = pool) {
  if (accountType === 'patient') {
    const [rows] = await connection.query(
      'SELECT * FROM patient WHERE id = ?',
      [accountId],
    );
    return rows[0] || null;
  }

  if (accountType === 'staff') {
    const [rows] = await connection.query(
      `SELECT id, name, email, role, hospital_id, is_active,
              must_change_password
         FROM staff
        WHERE id = ? AND role = ? AND is_active = 1`,
      [accountId, role],
    );
    return rows[0] || null;
  }

  if (accountType === 'admin') {
    const [rows] = await connection.query(
      `SELECT id, name, email, role
         FROM admin
        WHERE id = ? AND role = 'super_admin'`,
      [accountId],
    );
    return rows[0] || null;
  }

  return null;
}

async function sendCode(channel, destination, code) {
  if (channel === 'email') return sendOtpEmail(destination, code);
  return sendOtpSms(destination, code, OTP_EXPIRY_MINUTES);
}

async function createLoginChallenge(accountType, user, role, channel, destination) {
  const accountTables = {
    patient: 'patient',
    staff: 'staff',
    admin: 'admin',
  };
  const accountTable = accountTables[accountType];
  if (!accountTable) throw new Error('Unsupported OTP account type.');

  const connection = await pool.getConnection();
  let challengeId;
  const code = createCode();
  try {
    await connection.beginTransaction();
    const [accounts] = await connection.query(
      `SELECT id FROM ${accountTable} WHERE id = ? FOR UPDATE`,
      [user.id],
    );
    if (!accounts.length) {
      const error = new Error('Account no longer exists.');
      error.statusCode = 401;
      throw error;
    }

    const [recent] = await connection.query(
      `SELECT COUNT(*) AS total,
              SUM(created_at >= DATE_SUB(NOW(), INTERVAL ? SECOND)) AS cooling_down
         FROM auth_login_otp
        WHERE account_type = ?
          AND account_id = ?
          AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)`,
      [OTP_COOLDOWN_SECONDS, accountType, user.id],
    );
    if (Number(recent[0].cooling_down) > 0) {
      const error = new Error('Please wait a minute before requesting another code.');
      error.statusCode = 429;
      throw error;
    }
    if (Number(recent[0].total) >= OTP_MAX_REQUESTS) {
      const error = new Error('Too many code requests. Try again in 10 minutes.');
      error.statusCode = 429;
      throw error;
    }

    await connection.query(
      `UPDATE auth_login_otp
          SET used = 1
        WHERE account_type = ? AND account_id = ? AND used = 0`,
      [accountType, user.id],
    );
    const [result] = await connection.query(
      `INSERT INTO auth_login_otp
         (account_type, account_id, role, channel, destination, code_hash, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
      [
        accountType,
        user.id,
        role,
        channel,
        destination,
        hashOtp(code),
        OTP_EXPIRY_MINUTES,
      ],
    );
    challengeId = result.insertId;
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }

  try {
    await sendCode(channel, destination, code);
  } catch (error) {
    await pool.query(
      'UPDATE auth_login_otp SET used = 1 WHERE id = ?',
      [challengeId],
    );
    throw error;
  }

  return challengeId;
}

async function reserveRegistrationOtp(channel, destination) {
  const destinationHash = hashDestination(channel, destination);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      `INSERT IGNORE INTO auth_otp_rate_limit
         (scope, destination_hash, window_started_at, last_sent_at, request_count)
       VALUES ('patient-registration', ?, NOW(), '1970-01-01 00:00:00', 0)`,
      [destinationHash],
    );
    const [rows] = await connection.query(
      `SELECT request_count,
              last_sent_at >= DATE_SUB(NOW(), INTERVAL ? SECOND) AS cooling_down,
              window_started_at < DATE_SUB(NOW(), INTERVAL 10 MINUTE) AS reset_window
         FROM auth_otp_rate_limit
        WHERE scope = 'patient-registration' AND destination_hash = ?
        FOR UPDATE`,
      [OTP_COOLDOWN_SECONDS, destinationHash],
    );
    const limit = rows[0];
    if (Number(limit.cooling_down) === 1) {
      const error = new Error('Please wait a minute before requesting another code.');
      error.statusCode = 429;
      throw error;
    }

    const requestCount = Number(limit.reset_window)
      ? 0
      : Number(limit.request_count);
    if (requestCount >= OTP_MAX_REQUESTS) {
      const error = new Error('Too many code requests. Try again in 10 minutes.');
      error.statusCode = 429;
      throw error;
    }

    await connection.query(
      `UPDATE auth_otp_rate_limit
          SET window_started_at = IF(? = 1, NOW(), window_started_at),
              last_sent_at = NOW(),
              request_count = ?
        WHERE scope = 'patient-registration' AND destination_hash = ?`,
      [Number(limit.reset_window), requestCount + 1, destinationHash],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

exports.login = async (req, res) => {
  const { role, password } = req.body || {};
  const identifier = req.body?.identifier || req.body?.email || req.body?.phone;

  if (!allowedRole(role)) {
    return res.status(400).json({ error: 'Invalid login role.' });
  }
  if (typeof password !== 'string' || password.length === 0) {
    return res.status(400).json({ error: 'Password is required.' });
  }
  if (typeof identifier !== 'string' || !identifier.trim()) {
    return res.status(400).json({
      error: role === 'patient'
        ? 'Enter your phone number or email address.'
        : 'Enter your email address.',
    });
  }

  try {
    let accountType;
    let user;

    if (role === 'patient') {
      user = await findPatientByIdentifier(identifier);
      accountType = 'patient';
    } else if (role === 'super_admin') {
      const email = normalizeEmail(identifier);
      if (!email) return res.status(400).json({ error: 'Enter a valid email address.' });
      const [rows] = await pool.query(
        `SELECT * FROM admin
          WHERE LOWER(TRIM(email)) = ? AND role = 'super_admin'
          LIMIT 1`,
        [email],
      );
      user = rows[0] || null;
      accountType = 'admin';
    } else {
      const email = normalizeEmail(identifier);
      if (!email) return res.status(400).json({ error: 'Enter a valid email address.' });
      const [rows] = await pool.query(
        'SELECT * FROM staff WHERE LOWER(TRIM(email)) = ? AND role = ? LIMIT 1',
        [email, role],
      );
      user = rows[0] || null;
      accountType = 'staff';
    }

    if (!user || typeof user.password_hash !== 'string') {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    if (!(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    if (
      ['hospital_staff', 'hospital_admin', 'driver'].includes(role) &&
      Number(user.is_active) !== 1
    ) {
      return res.status(403).json({
        error: 'This account has been deactivated. Contact your administrator.',
      });
    }

    let channel;
    let destination;
    if (role === 'patient') {
      if (normalizeEmail(user.email)) {
        channel = 'email';
        destination = normalizeEmail(user.email);
      } else if (normalizeKenyanPhone(user.phone)) {
        channel = 'sms';
        destination = normalizeKenyanPhone(user.phone);
      } else {
        return res.status(403).json({
          error: 'Add an email address or phone number before signing in.',
        });
      }
    } else {
      channel = 'email';
      destination = normalizeEmail(user.email);
    }

    if (!destination) {
      return res.status(403).json({
        error: 'This account has no verified contact for a login code.',
      });
    }

    const challengeId = await createLoginChallenge(
      accountType,
      user,
      role,
      channel,
      destination,
    );
    return res.status(200).json({
      message: `Password accepted. A verification code was sent to ${destination}.`,
      requiresOtp: true,
      challengeId,
      channel,
      destinationHint: channel === 'email'
        ? destination.replace(/^(.).+(@.*)$/, '$1***$2')
        : `${destination.slice(0, 4)}***${destination.slice(-3)}`,
    });
  } catch (error) {
    console.error('Flexible login error:', error);
    return res.status(error.statusCode || 500).json({
      error: error.statusCode
        ? error.message
        : 'Login failed. Please try again.',
    });
  }
};

exports.verifyOtp = async (req, res) => {
  const challengeId = Number(req.body?.challengeId);
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!Number.isSafeInteger(challengeId) || challengeId < 1 || !/^\d{6}$/.test(code)) {
    return res.status(400).json({
      error: 'A valid challenge ID and six-digit code are required.',
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query(
      'SELECT * FROM auth_login_otp WHERE id = ? FOR UPDATE',
      [challengeId],
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(401).json({ error: 'Invalid or expired code.' });
    }

    const challenge = rows[0];
    if (
      Number(challenge.used) === 1 ||
      new Date(challenge.expires_at) <= new Date()
    ) {
      await connection.rollback();
      return res.status(401).json({ error: 'Invalid or expired code.' });
    }

    if (Number(challenge.attempts) >= OTP_MAX_ATTEMPTS) {
      await connection.query(
        'UPDATE auth_login_otp SET used = 1 WHERE id = ?',
        [challenge.id],
      );
      await connection.commit();
      return res.status(429).json({
        error: 'Too many incorrect attempts. Sign in again to request a new code.',
      });
    }

    if (!otpMatches(code, challenge.code_hash)) {
      const attempts = Number(challenge.attempts) + 1;
      await connection.query(
        'UPDATE auth_login_otp SET attempts = ?, used = ? WHERE id = ?',
        [attempts, attempts >= OTP_MAX_ATTEMPTS ? 1 : 0, challenge.id],
      );
      await connection.commit();
      return res.status(attempts >= OTP_MAX_ATTEMPTS ? 429 : 401).json({
        error: attempts >= OTP_MAX_ATTEMPTS
          ? 'Too many incorrect attempts. Sign in again to request a new code.'
          : 'Invalid or expired code.',
      });
    }

    const user = await getAccount(
      challenge.account_type,
      challenge.account_id,
      challenge.role,
      connection,
    );
    if (!user) {
      await connection.query(
        'UPDATE auth_login_otp SET used = 1 WHERE id = ?',
        [challenge.id],
      );
      await connection.commit();
      return res.status(401).json({ error: 'This account is no longer available.' });
    }

    if (challenge.account_type === 'patient') {
      if (challenge.channel === 'email') {
        await connection.query(
          'UPDATE patient SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?',
          [challenge.account_id],
        );
      } else if (challenge.channel === 'sms') {
        await connection.query(
          'UPDATE patient SET phone_verified_at = COALESCE(phone_verified_at, NOW()) WHERE id = ?',
          [challenge.account_id],
        );
      }
    }

    await connection.query(
      'UPDATE auth_login_otp SET used = 1 WHERE id = ?',
      [challenge.id],
    );
    await connection.commit();
    return res.status(200).json(signInResponse(user, challenge.role));
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Flexible OTP verification failed:', error);
    return res.status(error.statusCode || 500).json({
      error: error.statusCode
        ? error.message
        : 'Could not verify the code. Please try again.',
    });
  } finally {
    if (connection) connection.release();
  }
};

exports.requestPatientRegistrationOtp = async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const hasEmail = typeof req.body?.email === 'string' && req.body.email.trim() !== '';
  const hasPhone = typeof req.body?.phone === 'string' && req.body.phone.trim() !== '';
  const email = hasEmail ? normalizeEmail(req.body.email) : null;
  const phone = hasPhone ? normalizeKenyanPhone(req.body.phone) : null;
  const password = req.body?.password;

  if (hasEmail === hasPhone) {
    return res.status(400).json({
      error: 'Choose exactly one sign-up method: email or phone.',
    });
  }
  if (!name || name.length > 191) {
    return res.status(400).json({ error: 'Enter your full name.' });
  }
  if (req.body?.email && !email) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  if (req.body?.phone && !phone) {
    return res.status(400).json({
      error: 'Enter a valid Kenyan number, such as 0712345678.',
    });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    return res.status(400).json({
      error: 'Password must be between 8 and 72 characters.',
    });
  }
  if (req.body?.confirmPassword !== undefined && password !== req.body.confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  const channel = email ? 'email' : 'sms';
  const destination = email || phone;
  try {
    const [existingEmail] = email
      ? await pool.query(
        'SELECT id FROM patient WHERE LOWER(TRIM(email)) = ? LIMIT 1',
        [email],
      )
      : [[]];
    const phoneList = phoneVariants(phone);
    const [existingPhone] = phone
      ? await pool.query(
        `SELECT id FROM patient
          WHERE phone IN (${phoneList.map(() => '?').join(', ')})
          LIMIT 1`,
        phoneList,
      )
      : [[]];
    if (existingEmail.length || existingPhone.length) {
      return res.status(409).json({
        error: 'An account already uses this email or phone. Please sign in.',
      });
    }

    await reserveRegistrationOtp(channel, destination);

    const passwordHash = await bcrypt.hash(password, 10);
    const code = createCode();
    if (email && phone) {
      await pool.query(
        'DELETE FROM patient_registration_challenge WHERE email = ? OR phone = ?',
        [email, phone],
      );
    } else {
      const column = email ? 'email' : 'phone';
      await pool.query(
        `DELETE FROM patient_registration_challenge WHERE ${column} = ?`,
        [destination],
      );
    }
    const [result] = await pool.query(
      `INSERT INTO patient_registration_challenge
         (name, email, phone, password_hash, channel, code_hash, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))`,
      [
        name,
        email,
        phone,
        passwordHash,
        channel,
        hashOtp(code),
        OTP_EXPIRY_MINUTES,
      ],
    );

    try {
      await sendCode(channel, destination, code);
    } catch (error) {
      await pool.query(
        'DELETE FROM patient_registration_challenge WHERE id = ?',
        [result.insertId],
      );
      throw error;
    }

    return res.status(200).json({
      message: `A verification code was sent to ${
        channel === 'email'
          ? destination.replace(/^(.).+(@.*)$/, '$1***$2')
          : `${destination.slice(0, 4)}***${destination.slice(-3)}`
      }.`,
      challengeId: result.insertId,
      channel,
      destinationHint: channel === 'email'
        ? destination.replace(/^(.).+(@.*)$/, '$1***$2')
        : `${destination.slice(0, 4)}***${destination.slice(-3)}`,
    });
  } catch (error) {
    console.error('Flexible registration OTP request failed:', error);
    return res.status(error.statusCode || 500).json({
      error: error.statusCode
        ? error.message
        : 'Could not start registration. Please try again.',
    });
  }
};

exports.verifyPatientRegistrationOtp = async (req, res) => {
  const challengeId = Number(req.body?.challengeId);
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!Number.isSafeInteger(challengeId) || challengeId < 1 || !/^\d{6}$/.test(code)) {
    return res.status(400).json({
      error: 'A valid challenge ID and six-digit code are required.',
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query(
      'SELECT * FROM patient_registration_challenge WHERE id = ? FOR UPDATE',
      [challengeId],
    );
    if (!rows.length) {
      await connection.rollback();
      return res.status(401).json({ error: 'Invalid or expired code.' });
    }
    const pending = rows[0];
    if (new Date(pending.expires_at) <= new Date()) {
      await connection.query(
        'DELETE FROM patient_registration_challenge WHERE id = ?',
        [pending.id],
      );
      await connection.commit();
      return res.status(401).json({ error: 'Code expired. Request a new one.' });
    }
    if (Number(pending.attempts) >= OTP_MAX_ATTEMPTS) {
      await connection.query(
        'DELETE FROM patient_registration_challenge WHERE id = ?',
        [pending.id],
      );
      await connection.commit();
      return res.status(429).json({ error: 'Too many attempts. Restart registration.' });
    }
    if (!otpMatches(code, pending.code_hash)) {
      const attempts = Number(pending.attempts) + 1;
      if (attempts >= OTP_MAX_ATTEMPTS) {
        await connection.query(
          'DELETE FROM patient_registration_challenge WHERE id = ?',
          [pending.id],
        );
      } else {
        await connection.query(
          'UPDATE patient_registration_challenge SET attempts = ? WHERE id = ?',
          [attempts, pending.id],
        );
      }
      await connection.commit();
      return res.status(attempts >= OTP_MAX_ATTEMPTS ? 429 : 401).json({
        error: attempts >= OTP_MAX_ATTEMPTS
          ? 'Too many attempts. Restart registration.'
          : 'Incorrect verification code.',
      });
    }

    if (pending.email) {
      const [duplicates] = await connection.query(
        'SELECT id FROM patient WHERE LOWER(TRIM(email)) = ? LIMIT 1',
        [pending.email],
      );
      if (duplicates.length) {
        await connection.query(
          'DELETE FROM patient_registration_challenge WHERE id = ?',
          [pending.id],
        );
        await connection.commit();
        return res.status(409).json({
          error: 'An account already uses this email. Please sign in.',
        });
      }
    }
    if (pending.phone) {
      const variants = phoneVariants(pending.phone);
      const [duplicates] = await connection.query(
        `SELECT id FROM patient
          WHERE phone IN (${variants.map(() => '?').join(', ')})
          LIMIT 1`,
        variants,
      );
      if (duplicates.length) {
        await connection.query(
          'DELETE FROM patient_registration_challenge WHERE id = ?',
          [pending.id],
        );
        await connection.commit();
        return res.status(409).json({
          error: 'An account already uses this phone. Please sign in.',
        });
      }
    }

    const verifiedAt = new Date();
    const emailVerifiedAt = pending.channel === 'email' ? verifiedAt : null;
    const phoneVerifiedAt = pending.channel === 'sms' ? verifiedAt : null;
    const [result] = await connection.query(
      `INSERT INTO patient
         (name, email, phone, password_hash, email_verified_at, phone_verified_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        pending.name,
        pending.email,
        pending.phone,
        pending.password_hash,
        emailVerifiedAt,
        phoneVerifiedAt,
      ],
    );
    await connection.query(
      'DELETE FROM patient_registration_challenge WHERE id = ?',
      [pending.id],
    );
    await connection.commit();
    return res.status(201).json({
      message: 'Contact verified and patient account created.',
      patient: {
        id: result.insertId,
        name: pending.name,
        email: pending.email,
        phone: pending.phone,
      },
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Flexible registration OTP verification failed:', error);
    return res.status(500).json({
      error: 'Could not verify the code. Please try again.',
    });
  } finally {
    if (connection) connection.release();
  }
};

exports.googleLogin = async (req, res) => {
  const idToken = req.body?.idToken || req.body?.credential;
  const requestedRole = req.body?.role || 'patient';
  if (typeof idToken !== 'string' || !idToken) {
    return res.status(400).json({ error: 'Google ID token is required.' });
  }
  if (!allowedRole(requestedRole)) {
    return res.status(400).json({ error: 'Invalid account role.' });
  }

  const audiences = [
    process.env.GOOGLE_WEB_CLIENT_ID,
    process.env.GOOGLE_ANDROID_CLIENT_ID,
    process.env.GOOGLE_IOS_CLIENT_ID,
  ].filter(Boolean);
  if (!audiences.length) {
    return res.status(503).json({ error: 'Google sign-in is not configured.' });
  }

  let tokenVerified = false;
  try {
    const client = new OAuth2Client();
    const ticket = await client.verifyIdToken({ idToken, audience: audiences });
    tokenVerified = true;
    const payload = ticket.getPayload();
    const email = normalizeEmail(payload?.email);
    const googleId = payload?.sub;
    if (!email || !googleId || payload?.email_verified !== true) {
      return res.status(401).json({ error: 'Google account email is not verified.' });
    }

    let user;
    if (requestedRole === 'patient') {
      const [googleMatches] = await pool.query(
        'SELECT * FROM patient WHERE google_id = ? LIMIT 1',
        [googleId],
      );
      user = googleMatches[0] || null;

      if (!user) {
        const [emailMatches] = await pool.query(
          'SELECT * FROM patient WHERE LOWER(TRIM(email)) = ? LIMIT 1',
          [email],
        );
        if (emailMatches.length) {
          user = emailMatches[0];
          if (user.google_id && user.google_id !== googleId) {
            return res.status(409).json({
              error: 'This patient account is already linked to another Google account.',
            });
          }
          if (!user.email_verified_at) {
            const isGoogleHosted = email.endsWith('@gmail.com') || Boolean(payload.hd);
            if (!isGoogleHosted) {
              return res.status(409).json({
                error: 'Verify this email with your existing account before linking Google.',
              });
            }
          }
          await pool.query(
            `UPDATE patient
                SET google_id = ?, email_verified_at = COALESCE(email_verified_at, NOW())
              WHERE id = ?`,
            [googleId, user.id],
          );
          user.google_id = googleId;
          user.email_verified_at = user.email_verified_at || new Date();
        } else {
          const [result] = await pool.query(
            `INSERT INTO patient (name, email, google_id, email_verified_at)
             VALUES (?, ?, ?, NOW())`,
            [String(payload.name || email.split('@')[0]).slice(0, 191), email, googleId],
          );
          user = {
            id: result.insertId,
            name: String(payload.name || email.split('@')[0]).slice(0, 191),
            email,
            phone: null,
            role: 'patient',
          };
        }
      }
    } else if (requestedRole === 'super_admin') {
      const [rows] = await pool.query(
        `SELECT * FROM admin
          WHERE LOWER(TRIM(email)) = ? AND role = 'super_admin'
          LIMIT 1`,
        [email],
      );
      user = rows[0] || null;
    } else {
      const [rows] = await pool.query(
        `SELECT * FROM staff
          WHERE LOWER(TRIM(email)) = ? AND role = ? AND is_active = 1
          LIMIT 1`,
        [email, requestedRole],
      );
      user = rows[0] || null;
    }

    if (!user) {
      return res.status(403).json({
        error: 'No active account exists for this Google email and role.',
      });
    }
    return res.status(200).json(signInResponse(user, requestedRole));
  } catch (error) {
    console.error('Google sign-in failed:', error);
    return res.status(tokenVerified ? 500 : 401).json({
      error: tokenVerified
        ? 'Google sign-in could not be completed.'
        : 'Google sign-in could not be verified.',
    });
  }
};
