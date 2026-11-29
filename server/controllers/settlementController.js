const crypto = require('crypto');
const pool = require('../config/db');

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

function toCents(value, description) {
  if (value === null || value === undefined || value === '') {
    throw new Error(`${description} is missing`);
  }

  const amount = Number(value);
  const cents = Math.round(amount * 100);

  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(cents)) {
    throw new Error(`${description} must be a non-negative monetary amount`);
  }

  return cents;
}

function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

function getSettlementConfig() {
  const feeValue = process.env.SETTLEMENT_FEE_PERCENT;
  const minimumValue = process.env.SETTLEMENT_MIN_PAYOUT;
  const feePercent =
    feeValue === undefined || feeValue.trim() === ''
      ? 5
      : Number(feeValue);
  const minimumPayout =
    minimumValue === undefined || minimumValue.trim() === ''
      ? 0
      : Number(minimumValue);

  if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) {
    throw new Error('SETTLEMENT_FEE_PERCENT must be between 0 and 100');
  }

  return {
    feePercent,
    minimumPayoutCents: toCents(minimumPayout, 'SETTLEMENT_MIN_PAYOUT')
  };
}

function allocateFee(paymentRows, totalCents, feeCents) {
  const allocations = paymentRows.map((payment) => {
    const amountCents = toCents(payment.amount, `Payment ${payment.id} amount`);
    const exactFeeCents =
      totalCents === 0 ? 0 : (amountCents / totalCents) * feeCents;
    const allocatedFeeCents = Math.floor(exactFeeCents);

    return {
      payment,
      feeCents: allocatedFeeCents,
      fractionalCent: exactFeeCents - allocatedFeeCents
    };
  });

  let remainingCents =
    feeCents -
    allocations.reduce((sum, allocation) => sum + allocation.feeCents, 0);

  allocations.sort((left, right) => right.fractionalCent - left.fractionalCent);

  for (let index = 0; index < remainingCents; index += 1) {
    allocations[index % allocations.length].feeCents += 1;
  }

  return allocations;
}

function sumPaymentCents(payments) {
  return payments.reduce((sum, payment) => {
    const cents = toCents(payment.amount, `Payment ${payment.id} amount`);
    const total = sum + cents;

    if (!Number.isSafeInteger(total)) {
      throw new Error('Hospital payment total exceeds the supported range');
    }

    return total;
  }, 0);
}

async function performSettlement() {
  const { feePercent, minimumPayoutCents } = getSettlementConfig();
  const connection = await pool.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;

    const [dateRows] = await connection.query(
      "SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS period_date"
    );
    const periodDate = dateRows[0]?.period_date;

    if (!periodDate) {
      throw new Error('Could not determine the settlement period date');
    }

    const [paymentRows] = await connection.query(
      `SELECT id, hospital_id, amount
       FROM payment
       WHERE status = 'completed'
         AND settled = 0
       ORDER BY hospital_id, id
       FOR UPDATE`
    );

    const paymentsByHospital = new Map();
    for (const payment of paymentRows) {
      const hospitalId = Number(payment.hospital_id);
      if (!Number.isSafeInteger(hospitalId) || hospitalId <= 0) {
        throw new Error(`Payment ${payment.id} has an invalid hospital_id`);
      }

      const hospitalPayments = paymentsByHospital.get(hospitalId) || [];
      hospitalPayments.push(payment);
      paymentsByHospital.set(hospitalId, hospitalPayments);
    }

    const summary = {
      period_date: periodDate,
      settlements: [],
      skipped: [],
      totals: {
        total_collected: '0.00',
        platform_fee: '0.00',
        payout_amount: '0.00',
        payment_count: 0
      }
    };
    let totalCollectedCents = 0;
    let totalFeeCents = 0;
    let totalPayoutCents = 0;

    for (const [hospitalId, newPayments] of paymentsByHospital) {
      const newCollectedCents = sumPaymentCents(newPayments);
      const [existingRows] = await connection.query(
        `SELECT id, total_collected, payment_count, status
         FROM settlement
         WHERE hospital_id = ? AND period_date = ?
         FOR UPDATE`,
        [hospitalId, periodDate]
      );
      const existingSettlement = existingRows[0];

      if (existingSettlement?.status === 'paid') {
        summary.skipped.push({
          hospital_id: hospitalId,
          payment_count: newPayments.length,
          reason: 'period_already_paid'
        });
        continue;
      }

      if (existingSettlement && existingSettlement.status !== 'ready') {
        throw new Error(
          `Settlement ${existingSettlement.id} has an unsupported status`
        );
      }

      let previousCollectedCents = 0;
      let previousFeeCents = 0;
      let previousPaymentCount = 0;

      if (existingSettlement) {
        const [previousRows] = await connection.query(
          `SELECT id, amount
           FROM payment
           WHERE settlement_id = ? AND settled = 1
           ORDER BY id
           FOR UPDATE`,
          [existingSettlement.id]
        );
        previousCollectedCents = sumPaymentCents(previousRows);
        previousFeeCents = toCents(
          existingSettlement.platform_fee,
          `Settlement ${existingSettlement.id} platform fee`
        );
        previousPaymentCount = previousRows.length;

        if (
          previousCollectedCents !==
            toCents(
              existingSettlement.total_collected,
              `Settlement ${existingSettlement.id} total`
            ) ||
            previousPaymentCount !== Number(existingSettlement.payment_count)
        ) {
          throw new Error(
            `Settlement ${existingSettlement.id} does not match its payment records`
          );
        }
      }

      const totalForSettlementCents =
        previousCollectedCents + newCollectedCents;
      if (!Number.isSafeInteger(totalForSettlementCents)) {
        throw new Error('Hospital settlement total exceeds the supported range');
      }

      const newFeeCents = Math.round(
        newCollectedCents * (feePercent / 100)
      );
      const feeForSettlementCents = previousFeeCents + newFeeCents;
      if (!Number.isSafeInteger(feeForSettlementCents)) {
        throw new Error('Hospital settlement fee exceeds the supported range');
      }
      const payoutForSettlementCents =
        totalForSettlementCents - feeForSettlementCents;

      if (payoutForSettlementCents < minimumPayoutCents) {
        summary.skipped.push({
          hospital_id: hospitalId,
          payment_count: newPayments.length,
          total_collected: fromCents(totalForSettlementCents),
          payout_amount: fromCents(payoutForSettlementCents),
          minimum_payout: fromCents(minimumPayoutCents),
          reason: 'below_minimum_payout'
        });
        continue;
      }

      const feeAllocations = allocateFee(
        newPayments,
        newCollectedCents,
        newFeeCents
      );
      const newPayoutCents = newCollectedCents - newFeeCents;
      let settlementId;

      if (existingSettlement) {
        settlementId = existingSettlement.id;
        await connection.query(
          `UPDATE settlement
           SET total_collected = ?,
               platform_fee = ?,
               payout_amount = ?,
               payment_count = ?
           WHERE id = ? AND status = 'ready'`,
          [
            fromCents(totalForSettlementCents),
            fromCents(feeForSettlementCents),
            fromCents(payoutForSettlementCents),
            previousPaymentCount + newPayments.length,
            settlementId
          ]
        );
      } else {
        const [insertResult] = await connection.query(
          `INSERT INTO settlement
             (hospital_id, period_date, total_collected, platform_fee,
              payout_amount, payment_count, status)
           VALUES (?, ?, ?, ?, ?, ?, 'ready')`,
          [
            hospitalId,
            periodDate,
            fromCents(totalForSettlementCents),
            fromCents(feeForSettlementCents),
            fromCents(payoutForSettlementCents),
            newPayments.length
          ]
        );
        settlementId = insertResult.insertId;
      }

      for (const allocation of feeAllocations) {
        const [updateResult] = await connection.query(
          `UPDATE payment
           SET settled = 1,
               settled_at = NOW(),
               platform_fee = ?,
               settlement_id = ?
           WHERE id = ?
             AND status = 'completed'
             AND settled = 0`,
          [
            fromCents(allocation.feeCents),
            settlementId,
            allocation.payment.id
          ]
        );

        if (updateResult.affectedRows !== 1) {
          throw new Error(
            `Payment ${allocation.payment.id} could not be marked settled`
          );
        }
      }

      summary.settlements.push({
        settlement_id: settlementId,
        hospital_id: hospitalId,
        period_date: periodDate,
        total_collected: fromCents(newCollectedCents),
        platform_fee: fromCents(newFeeCents),
        payout_amount: fromCents(newPayoutCents),
        payment_count: newPayments.length,
        settlement_total_collected: fromCents(totalForSettlementCents),
        settlement_platform_fee: fromCents(feeForSettlementCents),
        settlement_payout_amount: fromCents(payoutForSettlementCents)
      });

      totalCollectedCents += newCollectedCents;
      totalFeeCents += newFeeCents;
      totalPayoutCents += newPayoutCents;
      summary.totals.payment_count += newPayments.length;
    }

    await connection.commit();
    transactionStarted = false;

    summary.totals.total_collected = fromCents(totalCollectedCents);
    summary.totals.platform_fee = fromCents(totalFeeCents);
    summary.totals.payout_amount = fromCents(totalPayoutCents);
    return summary;
  } catch (error) {
    if (transactionStarted) {
      await connection.rollback();
    }
    throw error;
  } finally {
    connection.release();
  }
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

exports.runSettlement = async (req, res) => {
  const expectedSecret = process.env.SETTLEMENT_SECRET;

  if (!expectedSecret) {
    console.error('SETTLEMENT_SECRET is not configured');
    return res.status(503).json({
      error: 'Settlement scheduler is not configured'
    });
  }

  const providedSecret = req.get('x-settlement-key') || '';
  const expectedBuffer = Buffer.from(expectedSecret);
  const providedBuffer = Buffer.from(providedSecret);

  if (
    expectedBuffer.length !== providedBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    return res.status(401).json({ error: 'Invalid settlement key' });
  }

  try {
    const summary = await performSettlement();
    return res.json(summary);
  } catch (error) {
    console.error('Settlement run failed:', error);
    return res.status(500).json({ error: 'Settlement run failed' });
  }
};

exports.runSettlementNow = async (req, res) => {
  try {
    const summary = await performSettlement();
    return res.json(summary);
  } catch (error) {
    console.error('Manual settlement run failed:', error);
    return res.status(500).json({ error: 'Settlement run failed' });
  }
};

exports.getSettlements = async (req, res) => {
  const filters = [];
  const values = [];
  const date = req.query.date;
  const status = req.query.status;

  if (date !== undefined) {
    if (typeof date !== 'string' || !isValidDate(date)) {
      return res.status(400).json({ error: 'Date must be in YYYY-MM-DD format' });
    }
    filters.push('s.period_date = ?');
    values.push(date);
  }

  if (status !== undefined) {
    if (!['ready', 'paid'].includes(status)) {
      return res.status(400).json({
        error: 'Status must be ready or paid'
      });
    }
    filters.push('s.status = ?');
    values.push(status);
  }

  const whereClause = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

  try {
    const [settlements] = await pool.query(
      `SELECT s.id, s.hospital_id, h.name AS hospital_name,
              s.period_date, s.total_collected, s.platform_fee,
              s.payout_amount, s.payment_count, s.status,
              s.created_at, s.paid_at
       FROM settlement s
       JOIN hospital h ON h.id = s.hospital_id
       ${whereClause}
       ORDER BY s.period_date DESC, h.name ASC`,
      values
    );
    const [feeRows] = await pool.query(
      `SELECT COALESCE(SUM(s.platform_fee), 0) AS total_fees_earned
       FROM settlement s`
    );

    return res.json({
      settlements,
      summary: {
        total_fees_earned: Number(feeRows[0].total_fees_earned || 0)
      }
    });
  } catch (error) {
    console.error('Settlement list error:', error);
    return res.status(500).json({ error: 'Failed to retrieve settlements' });
  }
};

exports.markSettlementPaid = async (req, res) => {
  const settlementId = Number(req.params.id);
  if (!Number.isSafeInteger(settlementId) || settlementId <= 0) {
    return res.status(400).json({ error: 'Invalid settlement ID' });
  }

  try {
    const [updateResult] = await pool.query(
      `UPDATE settlement
       SET status = 'paid', paid_at = NOW()
       WHERE id = ? AND status = 'ready'`,
      [settlementId]
    );
    const [rows] = await pool.query(
      `SELECT s.id, s.hospital_id, h.name AS hospital_name,
              s.period_date, s.total_collected, s.platform_fee,
              s.payout_amount, s.payment_count, s.status,
              s.created_at, s.paid_at
       FROM settlement s
       JOIN hospital h ON h.id = s.hospital_id
       WHERE s.id = ?`,
      [settlementId]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Settlement not found' });
    }

    return res.json({
      message: updateResult.affectedRows
        ? 'Settlement marked as paid'
        : 'Settlement was already paid',
      settlement: rows[0]
    });
  } catch (error) {
    console.error('Mark settlement paid error:', error);
    return res.status(500).json({ error: 'Failed to mark settlement as paid' });
  }
};

exports.getMyHospitalSettlements = async (req, res) => {
  const hospitalId = Number(req.user.hospital_id);
  if (!Number.isSafeInteger(hospitalId) || hospitalId <= 0) {
    return res.status(403).json({ error: 'No hospital is assigned to this account' });
  }

  try {
    const [[balanceRows], [settlements]] = await Promise.all([
      pool.query(
        `SELECT COUNT(*) AS payment_count,
                COALESCE(SUM(amount), 0) AS unsettled_balance
         FROM payment
         WHERE hospital_id = ?
           AND status = 'completed'
           AND settled = 0`,
        [hospitalId]
      ),
      pool.query(
        `SELECT id, period_date, total_collected, platform_fee,
                payout_amount, payment_count, status, created_at, paid_at
         FROM settlement
         WHERE hospital_id = ?
         ORDER BY period_date DESC, id DESC`,
        [hospitalId]
      )
    ]);

    const settlementIds = settlements.map((settlement) => settlement.id);
    if (settlementIds.length) {
      for (const settlement of settlements) {
        settlement.payments = [];
      }

      const placeholders = settlementIds.map(() => '?').join(', ');
      const [payments] = await pool.query(
        `SELECT p.id AS payment_id, p.settlement_id, p.case_id,
                p.amount, p.platform_fee, p.payment_mode,
                p.mpesa_ref, p.paid_at, c.status AS case_status
         FROM payment p
         JOIN \`case\` c ON c.id = p.case_id
         WHERE p.hospital_id = ?
           AND p.settled = 1
           AND p.settlement_id IN (${placeholders})
         ORDER BY p.paid_at DESC, p.id DESC`,
        [hospitalId, ...settlementIds]
      );
      const settlementById = new Map(
        settlements.map((settlement) => [Number(settlement.id), settlement])
      );

      for (const payment of payments) {
        const settlement = settlementById.get(Number(payment.settlement_id));
        if (!settlement) {
          throw new Error(
            `Payment ${payment.payment_id} references an unknown settlement`
          );
        }
        settlement.payments.push(payment);
      }
    } else {
      for (const settlement of settlements) {
        settlement.payments = [];
      }
    }

    return res.json({
      unsettled_balance: Number(balanceRows[0].unsettled_balance || 0),
      unsettled_payment_count: Number(balanceRows[0].payment_count || 0),
      settlements
    });
  } catch (error) {
    console.error('Hospital settlement history error:', error);
    return res.status(500).json({
      error: 'Failed to retrieve hospital settlements'
    });
  }
};

exports.runCatchUpCheck = async () => {
  const [rows] = await pool.query(
    'SELECT MAX(created_at) AS latest_created_at FROM settlement'
  );
  const latestCreatedAt = rows[0]?.latest_created_at;

  if (latestCreatedAt) {
    const latestTime = new Date(latestCreatedAt).getTime();
    if (!Number.isFinite(latestTime)) {
      throw new Error('Could not parse the latest settlement timestamp');
    }

    if (Date.now() - latestTime < DAY_IN_MILLISECONDS) {
      console.log('Settlement catch-up skipped; a recent settlement exists');
      return null;
    }
  }

  console.log('Running settlement catch-up check');
  return performSettlement();
};
