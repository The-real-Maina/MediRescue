const pool = require('../config/db');

async function ensureTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notification (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      recipient_role VARCHAR(32) NOT NULL,
      recipient_id BIGINT UNSIGNED NOT NULL,
      case_id BIGINT UNSIGNED NULL,
      type VARCHAR(64) NOT NULL,
      title VARCHAR(160) NOT NULL,
      body VARCHAR(500) NOT NULL,
      data JSON NULL,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      INDEX idx_notification_recipient (recipient_role, recipient_id, is_read, created_at)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS push_device (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      recipient_role VARCHAR(32) NOT NULL,
      recipient_id BIGINT UNSIGNED NOT NULL,
      expo_push_token VARCHAR(255) NOT NULL,
      platform VARCHAR(32) NULL,
      last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_push_device_recipient_token (recipient_role, recipient_id, expo_push_token),
      INDEX idx_push_device_recipient (recipient_role, recipient_id)
    )
  `);
}

async function sendExpoPush(recipientRole, recipientId, title, body, data = {}) {
  const [devices] = await pool.query(
    `SELECT expo_push_token
       FROM push_device
      WHERE recipient_role = ? AND recipient_id = ?`,
    [recipientRole, recipientId],
  );

  const messages = devices
    .map((device) => device.expo_push_token)
    .filter((token) => typeof token === 'string' && token.startsWith('ExponentPushToken'))
    .map((token) => ({
      to: token,
      sound: 'default',
      title,
      body,
      data,
    }));

  if (messages.length === 0) return;

  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
  } catch (error) {
    console.error('Expo push send failed:', error.message);
  }
}

async function createNotification({
  recipientRole,
  recipientId,
  caseId = null,
  type,
  title,
  body,
  data = {},
}) {
  if (!recipientId) return;

  await pool.query(
    `INSERT INTO notification
       (recipient_role, recipient_id, case_id, type, title, body, data)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      recipientRole,
      recipientId,
      caseId,
      type,
      title,
      body,
      JSON.stringify(data),
    ],
  );

  await sendExpoPush(recipientRole, recipientId, title, body, data);
}

module.exports = {
  ensureTables,
  createNotification,
};
