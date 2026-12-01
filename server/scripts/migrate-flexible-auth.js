require('dotenv').config();

const pool = require('../config/db');

const IDENTIFIER = /^[A-Za-z0-9_]+$/;
const PHONE_COLUMN_TYPES = /^(varchar|char)\(\d+\)$/i;
const PASSWORD_COLUMN_TYPES = /^(varchar|char|text|mediumtext|longtext)(\(\d+\))?$/i;

function assertIdentifier(value) {
  if (!IDENTIFIER.test(value)) {
    throw new Error('Unexpected database identifier in schema metadata.');
  }
  return value;
}

function normalizeKenyanPhone(value) {
  const phone = String(value || '').trim().replace(/[\s()-]/g, '');
  if (/^0[17]\d{8}$/.test(phone)) return `+254${phone.slice(1)}`;
  if (/^254[17]\d{8}$/.test(phone)) return `+${phone}`;
  if (/^\+254[17]\d{8}$/.test(phone)) return phone;
  return null;
}

async function getColumn(columnName) {
  const [rows] = await pool.query(
    `SELECT COLUMN_TYPE, CHARACTER_SET_NAME, COLLATION_NAME,
            COLUMN_DEFAULT, IS_NULLABLE
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'patient'
        AND COLUMN_NAME = ?`,
    [columnName],
  );
  return rows[0] || null;
}

async function ensureColumn(columnName, definition) {
  const existing = await getColumn(columnName);
  if (existing) return existing;

  await pool.query(
    `ALTER TABLE patient ADD COLUMN ${assertIdentifier(columnName)} ${definition}`,
  );
  return getColumn(columnName);
}

function nullableColumnDefinition(column, allowedTypes) {
  if (!allowedTypes.test(column.COLUMN_TYPE)) {
    throw new Error(
      `Cannot safely change patient column type "${column.COLUMN_TYPE}".`,
    );
  }

  const characterSet = column.CHARACTER_SET_NAME
    ? ` CHARACTER SET ${assertIdentifier(column.CHARACTER_SET_NAME)}`
    : '';
  const collation = column.COLLATION_NAME
    ? ` COLLATE ${assertIdentifier(column.COLLATION_NAME)}`
    : '';
  return `${column.COLUMN_TYPE}${characterSet}${collation} NULL DEFAULT NULL`;
}

async function ensureNullableColumn(columnName, allowedTypes) {
  const column = await getColumn(columnName);
  if (!column) {
    throw new Error(`Required patient column "${columnName}" was not found.`);
  }
  if (column.IS_NULLABLE === 'YES' && column.COLUMN_DEFAULT === null) return;

  await pool.query(
    `ALTER TABLE patient MODIFY COLUMN ${assertIdentifier(columnName)} ${
      nullableColumnDefinition(column, allowedTypes)
    }`,
  );
}

async function ensureExistingColumnNullable(columnName, allowedTypes) {
  const column = await getColumn(columnName);
  if (!column) return;
  if (column.IS_NULLABLE === 'YES' && column.COLUMN_DEFAULT === null) return;

  await pool.query(
    `ALTER TABLE patient MODIFY COLUMN ${assertIdentifier(columnName)} ${
      nullableColumnDefinition(column, allowedTypes)
    }`,
  );
}

async function assertNoDuplicateIdentities() {
  const [emailDuplicates] = await pool.query(
    `SELECT LOWER(TRIM(email)) AS identity, COUNT(*) AS total
       FROM patient
      WHERE email IS NOT NULL AND TRIM(email) <> ''
      GROUP BY LOWER(TRIM(email))
     HAVING COUNT(*) > 1
      LIMIT 10`,
  );

  if (emailDuplicates.length) {
    throw new Error(
      `Resolve duplicate patient emails before migration: ${
        emailDuplicates.map((row) => row.identity).join(', ')
      }`,
    );
  }

  const [phoneRows] = await pool.query(
    "SELECT id, phone FROM patient WHERE phone IS NOT NULL AND TRIM(phone) <> ''",
  );
  const phonesByCanonicalValue = new Map();

  for (const row of phoneRows) {
    const normalized = normalizeKenyanPhone(row.phone);
    if (!normalized) continue;

    const ids = phonesByCanonicalValue.get(normalized) || [];
    ids.push(String(row.id));
    phonesByCanonicalValue.set(normalized, ids);
  }

  const duplicatePhones = [...phonesByCanonicalValue.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([phone, ids]) => `${phone} (patient IDs: ${ids.join(', ')})`);

  if (duplicatePhones.length) {
    throw new Error(
      `Resolve duplicate Kenyan phone identities before migration: ${
        duplicatePhones.slice(0, 10).join('; ')
      }`,
    );
  }
}

async function hasSingleColumnUniqueIndex(columnName) {
  const [rows] = await pool.query(
    `SELECT INDEX_NAME,
            MIN(NON_UNIQUE) AS non_unique,
            COUNT(*) AS column_count,
            MAX(COLUMN_NAME) AS column_name
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'patient'
      GROUP BY INDEX_NAME`,
  );

  return rows.some(
    (row) =>
      Number(row.non_unique) === 0 &&
      Number(row.column_count) === 1 &&
      row.column_name === columnName,
  );
}

async function ensureUniqueIndex(columnName, indexName) {
  if (await hasSingleColumnUniqueIndex(columnName)) return;

  await pool.query(
    `ALTER TABLE patient ADD UNIQUE INDEX ${assertIdentifier(indexName)} (${assertIdentifier(columnName)})`,
  );
}

async function runMigration() {
  const [patientTables] = await pool.query(
    `SELECT TABLE_NAME
       FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'patient'`,
  );
  if (patientTables.length === 0) {
    throw new Error('The patient table was not found in the configured database.');
  }

  await ensureColumn('email', 'VARCHAR(254) NULL');
  await ensureColumn('google_id', 'VARCHAR(255) NULL');
  await ensureColumn('email_verified_at', 'DATETIME NULL');
  await ensureColumn('phone_verified_at', 'DATETIME NULL');

  await ensureExistingColumnNullable(
    'email',
    /^(varchar|char)\(\d+\)$/i,
  );
  await ensureExistingColumnNullable(
    'google_id',
    /^(varchar|char)\(\d+\)$/i,
  );
  await ensureExistingColumnNullable(
    'email_verified_at',
    /^(datetime|timestamp)(\(\d+\))?$/i,
  );
  await ensureExistingColumnNullable(
    'phone_verified_at',
    /^(datetime|timestamp)(\(\d+\))?$/i,
  );
  await ensureNullableColumn('phone', PHONE_COLUMN_TYPES);
  await ensureNullableColumn('password_hash', PASSWORD_COLUMN_TYPES);
  await assertNoDuplicateIdentities();

  await pool.query(
    `UPDATE patient
        SET email = NULL
      WHERE email IS NOT NULL AND TRIM(email) = ''`,
  );
  await pool.query(
    `UPDATE patient
        SET phone = NULL
      WHERE phone IS NOT NULL AND TRIM(phone) = ''`,
  );
  await pool.query(
    `UPDATE patient
        SET google_id = NULL
      WHERE google_id IS NOT NULL AND TRIM(google_id) = ''`,
  );
  await pool.query(
    `UPDATE patient
        SET email = LOWER(TRIM(email))
      WHERE email IS NOT NULL AND email <> LOWER(TRIM(email))`,
  );

  await ensureUniqueIndex('email', 'uq_patient_email');
  await ensureUniqueIndex('google_id', 'uq_patient_google_id');
  await ensureUniqueIndex('phone', 'uq_patient_phone');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_login_otp (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      account_type VARCHAR(16) NOT NULL,
      account_id BIGINT UNSIGNED NOT NULL,
      role VARCHAR(32) NOT NULL,
      channel VARCHAR(8) NOT NULL,
      destination VARCHAR(254) NOT NULL,
      code_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
      used TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      INDEX idx_auth_login_account_created (account_type, account_id, created_at),
      INDEX idx_auth_login_used_expiry (used, expires_at)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS patient_registration_challenge (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(191) NOT NULL,
      email VARCHAR(254) NULL,
      phone VARCHAR(32) NULL,
      password_hash VARCHAR(255) NOT NULL,
      channel VARCHAR(8) NOT NULL,
      code_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      INDEX idx_patient_reg_email_created (email, created_at),
      INDEX idx_patient_reg_phone_created (phone, created_at),
      INDEX idx_patient_reg_expiry (expires_at)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS auth_otp_rate_limit (
      scope VARCHAR(32) NOT NULL,
      destination_hash CHAR(64) NOT NULL,
      window_started_at DATETIME NOT NULL,
      last_sent_at DATETIME NOT NULL,
      request_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
      PRIMARY KEY (scope, destination_hash)
    )
  `);

  console.log('Flexible authentication schema is ready.');
}

runMigration()
  .catch((error) => {
    console.error('Flexible authentication migration failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
