import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const API_ORIGIN = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const API_URL = `${API_ORIGIN}/api/settlement/my-hospital`

const styles = {
  page: { maxWidth: 1100, margin: '0 auto', color: '#10243a', fontFamily: "'Segoe UI', Arial, sans-serif" },
  heading: { fontSize: 26, fontWeight: 850, margin: '0 0 7px' },
  subtitle: { color: '#64748b', fontSize: 13, lineHeight: 1.6, margin: '0 0 22px' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 },
  button: { border: '1px solid #cbd5e1', background: '#fff', color: '#334155', borderRadius: 8, padding: '9px 12px', fontSize: 12, fontWeight: 750, cursor: 'pointer' },
  panel: { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 13, padding: 18, marginBottom: 18, boxShadow: '0 5px 18px #102a4308' },
  cardRow: { display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 },
  balance: { background: '#fff', border: '1px solid #e2e8f0', borderLeft: '4px solid #e52634', borderRadius: 12, padding: '16px 19px', minWidth: 225, flex: '1 1 225px' },
  balanceLabel: { color: '#64748b', fontSize: 12, fontWeight: 700, marginBottom: 6 },
  balanceValue: { color: '#10243a', fontSize: 25, fontWeight: 850 },
  tableWrap: { width: '100%', overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 9 },
  table: { width: '100%', minWidth: 720, borderCollapse: 'collapse', textAlign: 'left' },
  th: { background: '#f3f7fb', color: '#64748b', padding: '11px 10px', fontSize: 10, letterSpacing: '.5px', textTransform: 'uppercase', whiteSpace: 'nowrap', borderBottom: '1px solid #e2e8f0' },
  td: { padding: '12px 10px', fontSize: 12, color: '#10243a', whiteSpace: 'nowrap', borderBottom: '1px solid #edf1f5' },
  error: { border: '1px solid #fecaca', background: '#fef2f2', color: '#991b1b', borderRadius: 9, padding: 13, marginBottom: 16 },
  empty: { padding: 30, color: '#64748b', textAlign: 'center', fontSize: 13 }
}

function formatMoney(value) {
  const amount = Number(value)
  return Number.isFinite(amount)
    ? `KSh ${amount.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '—'
}

function formatDate(value, withTime = false) {
  if (!value) return '—'
  const raw = String(value)
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00` : raw)
  if (Number.isNaN(date.getTime())) return raw
  return date.toLocaleString('en-KE', withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' })
}

function StatusBadge({ status }) {
  const isPaid = status === 'paid'
  return (
    <span style={{
      display: 'inline-block',
      background: isPaid ? '#dcfce7' : '#fef3c7',
      color: isPaid ? '#166534' : '#92400e',
      borderRadius: 30,
      padding: '5px 9px',
      fontSize: 11,
      fontWeight: 800,
      textTransform: 'capitalize'
    }}>
      {status}
    </span>
  )
}

export default function HospitalSettlements() {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadSettlements = useCallback(async (signal) => {
    setLoading(true)
    setError('')
    try {
      const token = localStorage.getItem('medirescue_token')
      if (!token) {
        navigate('/login', { replace: true })
        return
      }

      const response = await fetch(API_URL, {
        headers: { Authorization: `Bearer ${token}` },
        signal
      })
      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('medirescue_token')
        localStorage.removeItem('medirescue_user')
        navigate('/login', { replace: true })
        return
      }

      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Failed to load settlements')
      if (!Array.isArray(result.settlements)) {
        throw new Error('Unexpected settlement response')
      }
      if (!signal?.aborted) setData(result)
    } catch (err) {
      if (err.name !== 'AbortError' && !signal?.aborted) {
        setError(err.message || 'Failed to load settlements')
      }
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [navigate])

  useEffect(() => {
    const controller = new AbortController()
    loadSettlements(controller.signal)
    return () => controller.abort()
  }, [loadSettlements])

  const settlements = data?.settlements || []

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.heading}>Hospital Settlements</h1>
          <p style={styles.subtitle}>
            View your unsettled balance, payout history, and the payments included in each settlement.
          </p>
        </div>
        <button
          type="button"
          style={styles.button}
          disabled={loading}
          onClick={() => loadSettlements()}
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {error && <div role="alert" style={styles.error}>{error}</div>}

      <div style={styles.cardRow}>
        <div style={styles.balance}>
          <div style={styles.balanceLabel}>Unsettled balance</div>
          <div style={styles.balanceValue}>{formatMoney(data?.unsettled_balance)}</div>
        </div>
        <div style={{ ...styles.balance, borderLeftColor: '#1d4ed8' }}>
          <div style={styles.balanceLabel}>Unsettled payments</div>
          <div style={styles.balanceValue}>{data?.unsettled_payment_count ?? '—'}</div>
        </div>
      </div>

      <section style={styles.panel}>
        <h2 style={{ margin: '0 0 15px', fontSize: 18 }}>Settlement history</h2>
        {loading ? (
          <div style={styles.empty}>Loading settlement history…</div>
        ) : !error && settlements.length === 0 ? (
          <div style={styles.empty}>No settlements are available yet.</div>
        ) : !error ? (
          <div style={{ display: 'grid', gap: 13 }}>
            {settlements.map((settlement) => {
              const payments = settlement.payments || []
              return (
                <article
                  key={settlement.id}
                  style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 14 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <strong style={{ fontSize: 14 }}>Settlement #{settlement.id}</strong>
                      <div style={{ color: '#64748b', fontSize: 12, marginTop: 4 }}>
                        {formatDate(settlement.period_date)}
                      </div>
                    </div>
                    <StatusBadge status={settlement.status} />
                  </div>

                  <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', margin: '15px 0', fontSize: 12 }}>
                    <span><b>Collected:</b> {formatMoney(settlement.total_collected)}</span>
                    <span><b>Platform fee:</b> {formatMoney(settlement.platform_fee)}</span>
                    <span><b>Payout:</b> {formatMoney(settlement.payout_amount)}</span>
                    <span><b>Payments:</b> {settlement.payment_count}</span>
                  </div>

                  <details>
                    <summary style={{ cursor: 'pointer', color: '#1d4ed8', fontSize: 12, fontWeight: 750 }}>
                      View {payments.length} payment(s) and cases
                    </summary>
                    {payments.length ? (
                      <div style={{ ...styles.tableWrap, marginTop: 12 }}>
                        <table style={styles.table}>
                          <thead>
                            <tr>
                              {['Payment', 'Case', 'Amount', 'Allocated fee', 'Payment mode', 'Paid at']
                                .map((heading) => <th key={heading} style={styles.th}>{heading}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {payments.map((payment) => (
                              <tr key={payment.payment_id}>
                                <td style={styles.td}>#{payment.payment_id}</td>
                                <td style={styles.td}>
                                  #{payment.case_id}
                                  {payment.case_status
                                    ? <div style={{ color: '#64748b', fontSize: 10 }}>{payment.case_status.replaceAll('_', ' ')}</div>
                                    : null}
                                </td>
                                <td style={styles.td}>{formatMoney(payment.amount)}</td>
                                <td style={styles.td}>{formatMoney(payment.platform_fee)}</td>
                                <td style={styles.td}>{payment.payment_mode || '—'}</td>
                                <td style={styles.td}>{formatDate(payment.paid_at, true)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p style={{ color: '#64748b', fontSize: 12, margin: '12px 0 0' }}>
                        No payment details were returned for this settlement.
                      </p>
                    )}
                  </details>
                </article>
              )
            })}
          </div>
        ) : null}
      </section>
    </div>
  )
}
