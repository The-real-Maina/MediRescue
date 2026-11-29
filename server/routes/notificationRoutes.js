const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');

router.get('/', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, case_id, type, title, body, data, is_read, created_at
         FROM notification
        WHERE recipient_role = ? AND recipient_id = ?
        ORDER BY created_at DESC
        LIMIT 100`,
      [req.user.role, req.user.id],
    );

    res.json(rows);
  } catch (error) {
    console.error('Fetch notifications failed:', error);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

router.get('/unread-count', authenticate, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS count
         FROM notification
        WHERE recipient_role = ? AND recipient_id = ? AND is_read = FALSE`,
      [req.user.role, req.user.id],
    );
    res.json({ count: Number(rows[0]?.count || 0) });
  } catch (error) {
    console.error('Fetch unread notification count failed:', error);
    res.status(500).json({ error: 'Failed to fetch unread notification count' });
  }
});

router.patch('/:id/read', authenticate, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid notification ID' });
  }

  await pool.query(
    `UPDATE notification
        SET is_read = TRUE
      WHERE id = ? AND recipient_role = ? AND recipient_id = ?`,
    [id, req.user.role, req.user.id],
  );
  res.json({ success: true });
});

router.patch('/read-all', authenticate, async (req, res) => {
  await pool.query(
    `UPDATE notification
        SET is_read = TRUE
      WHERE recipient_role = ? AND recipient_id = ? AND is_read = FALSE`,
    [req.user.role, req.user.id],
  );
  res.json({ success: true });
});

router.put('/push-token', authenticate, async (req, res) => {
  const { expoPushToken, platform } = req.body || {};
  if (
    typeof expoPushToken !== 'string'
    || !expoPushToken.startsWith('ExponentPushToken')
  ) {
    return res.status(400).json({ error: 'Invalid Expo push token' });
  }

  await pool.query(
    `INSERT INTO push_device
       (recipient_role, recipient_id, expo_push_token, platform)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE last_seen_at = CURRENT_TIMESTAMP`,
    [req.user.role, req.user.id, expoPushToken, platform || null],
  );
  res.json({ success: true });
});

module.exports = router;
