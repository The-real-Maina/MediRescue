import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const API_ORIGIN = import.meta.env.VITE_API_URL || 'http://localhost:5000'
const API_URL = `${API_ORIGIN}/api/settlement`

const styles = {
  page: { maxWidth: 1240, margin: '0 auto', color: '#10243a', fontFamily: "'Segoe UI', Arial, sans-serif" },
  heading: { fontSize: 28, fontWeight: 850, margin: '0 0 7px' },
  subtitle: { color: '#64748b', fontSize: 14, lineHeight: 1.6, margin: '0 0 22px' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 22 },
  controls: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' },
  input: { border: '1px solid #cbd5e1', borderRadius: 8, padding: '9px 11px', fontSize: 13, color: '#10243a', background: '#fff' },
  button: { border: '1px solid #1d4ed8', background: '#1d4ed8', color: '#fff', borderRadius: 8, padding: '10px 14px', fontSize: 12, fontWeight: 750, cursor: 'pointer' },
  buttonSecondary: { border: '1px solid #cbd5e1', background: '#fff', color: '#334155', borderRadius: 8, padding: '9px 12px', fontSize: 12, fontWeight: 750, cursor: 'pointer' },
  panel: { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 13, padding: 18, marginBottom: 18, boxShadow: '0 5px 18px #102a4308' },
  stat: { background: '#fff', border: '1px solid #e2e8f0', borderLeft: '4px solid #0f766e', borderRadius: 12, padding: '15px 18px', minWidth: 220, marginBottom: 18 },
  label: { color: '#64748b', fontSize: 12, fontWeight: 700, marginBottom: 7 },
  value: { color: '#10243a', fontSize: 25, fontWeight: 850 },
  tableWrap: { width: '100%', overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 9 },
  table: { width: '100%', minWidth: 860, borderCollapse: 'collapse', textAlign: 'left' },
  th: { background: '#f3f7fb', color: '#64748b', padding: '12px 11px', fontSize: 10, letterSpacing: '.5px', textTransform: 'uppercase', whiteSpace: 'nowrap', borderBottom: '1px solid #e2e8f0' },
  td: { padding: '13px 11px', fontSize: 12, color: '#10243a', whiteSpace: 'nowrap', borderBottom: '1px solid #edf1f5' },
  error: { border: '1px solid #fecaca', background: '#fef2f2', color: '#991b1b', borderRadius: 9, padding: 13, marginBottom: 16 },
  notice: { border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#166534', borderRadius: 9, padding: 13, marginBottom: 16 },
  empty: { padding: 35, color: '#64748b', textAlign: 'center', fontSize: 13 }
}

function formatMoney(value) {
  const amount = Number(value)
  return Number.isFinite(amount)
    ? `KSh ${amount.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : '—'
}

function formatDate(value) {
  if (!value) return '—'
  const raw = String(value)
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00` : raw)
  return Number.isNaN(date.getTime())
    ? raw
    : date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })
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

export default function SettlementManagement() {
  const navigate = useNavigate()
  const [settlements, setSettlements] = useState([])
  const [totalFees, setTotalFees] = useState(0)
  const [date, setDate] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadSettlements = useCallback(async (signal) => {
    setLoading(true)
    setError('')

    try {
      const token = localStorage.getItem('medirescue_token')
      if (!token) {
        navigate('/login', { replace: true })
        return
      }

      const query = new URLSearchParams()
      if (date) query.set('date', date)
      if (status) query.set('status', status)
      const queryString = query.toString()
      const response = await fetch(
        `${API_URL}${queryString ? `?${queryString}` : ''}`,
        { headers: { Authorization: `Bearer ${token}` }, signal }
      )

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('medirescue_token')
        localStorage.removeItem('medirescue_user')
        navigate('/login', { replace: true })
        return
      }

      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Failed to load settlements')
      if (!Array.isArray(data.settlements)) {
        throw new Error('Unexpected settlement response')
      }
      if (!signal?.aborted) {
        setSettlements(data.settlements)
        setTotalFees(Number(data.summary?.total_fees_earned) || 0)
      }
    } catch (err) {
      if (err.name !== 'AbortError' && !signal?.aborted) {
        setError(err.message || 'Failed to load settlements')
      }
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [date, navigate, status])

  useEffect(() => {
    const controller = new AbortController()
    loadSettlements(controller.signal)
    return () => controller.abort()
  }, [loadSettlements])

  async function runSettlement() {
    setSaving('run')
    setError('')
    setNotice('')
    try {
      const token = localStorage.getItem('medirescue_token')
      const response = await fetch(`${API_URL}/run-now`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      })
      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('medirescue_token')
        localStorage.removeItem('medirescue_user')
        navigate('/login', { replace: true })
        return
      }

      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Settlement run failed')
      const count = Number(data.totals?.payment_count) || 0
      setNotice(`Settlement run completed. ${count} payment(s) were settled.`)
      await loadSettlements()
    } catch (err) {
      setError(err.message || 'Settlement run failed')
    } finally {
      setSaving('')
    }
  }

  async function markAsPaid(settlementId) {
    setSaving(String(settlementId))
    setError('')
    setNotice('')
    try {
      const token = localStorage.getItem('medirescue_token')
      const response = await fetch(`${API_URL}/${settlementId}/paid`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      })
      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('medirescue_token')
        localStorage.removeItem('medirescue_user')
        navigate('/login', { replace: true })
        return
      }

      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not mark settlement paid')
      setNotice(data.message || 'Settlement marked as paid')
      await loadSettlements()
    } catch (err) {
      setError(err.message || 'Could not mark settlement paid')
    } finally {
      setSaving('')
    }
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.heading}>Hospital Settlements</h1>
          <p style={styles.subtitle}>
            Review daily hospital payouts, platform fees, and transfer status.
          </p>
        </div>
        <div style={styles.controls}>
          <button
            type="button"
            style={styles.button}
            disabled={Boolean(saving)}
            onClick={runSettlement}
          >
            {saving === 'run' ? 'Running…' : 'Run settlement now'}
          </button>
          <button
            type="button"
            style={styles.buttonSecondary}
            disabled={loading}
            onClick={() => loadSettlements()}
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && <div role="alert" style={styles.error}>{error}</div>}
      {notice && <div role="status" style={styles.notice}>{notice}</div>}

      <div style={styles.stat}>
        <div style={styles.label}>Total platform fees earned</div>
        <div style={styles.value}>{formatMoney(totalFees)}</div>
      </div>

      <section style={styles.panel}>
        <div style={{ ...styles.header, marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Settlement records</h2>
            <p style={{ color: '#64748b', fontSize: 12, margin: '5px 0 0' }}>
              {settlements.length} settlement(s)
            </p>
          </div>
          <div style={styles.controls}>
            <label style={{ display: 'grid', gap: 5, fontSize: 11, color: '#64748b', fontWeight: 700 }}>
              Date
              <input
                type="date"
                aria-label="Filter settlements by date"
                style={styles.input}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <label style={{ display: 'grid', gap: 5, fontSize: 11, color: '#64748b', fontWeight: 700 }}>
              Status
              <select
                aria-label="Filter settlements by status"
                style={styles.input}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                <option value="ready">Ready</option>
                <option value="paid">Paid</option>
              </select>
            </label>
          </div>
        </div>

        {loading ? (
          <div style={styles.empty}>Loading settlements…</div>
        ) : !error && settlements.length === 0 ? (
          <div style={styles.empty}>No settlement records match these filters.</div>
        ) : !error ? (
          <div style={styles.tableWrap}>
            <table style={styles.table}>
              <thead>
                <tr>
                  {['Hospital', 'Date', 'Collected', 'Platform fee', 'Payout', 'Payments', 'Status', 'Action']
                    .map((heading) => <th key={heading} style={styles.th}>{heading}</th>)}
                </tr>
              </thead>
              <tbody>
                {settlements.map((settlement) => (
                  <tr key={settlement.id}>
                    <td style={styles.td}>{settlement.hospital_name}</td>
                    <td style={styles.td}>{formatDate(settlement.period_date)}</td>
                    <td style={styles.td}>{formatMoney(settlement.total_collected)}</td>
                    <td style={styles.td}>{formatMoney(settlement.platform_fee)}</td>
                    <td style={{ ...styles.td, fontWeight: 800 }}>{formatMoney(settlement.payout_amount)}</td>
                    <td style={styles.td}>{settlement.payment_count}</td>
                    <td style={styles.td}><StatusBadge status={settlement.status} /></td>
                    <td style={styles.td}>
                      {settlement.status === 'ready' ? (
                        <button
                          type="button"
                          style={styles.buttonSecondary}
                          disabled={Boolean(saving)}
                          onClick={() => markAsPaid(settlement.id)}
                        >
                          {saving === String(settlement.id) ? 'Saving…' : 'Mark as paid'}
                        </button>
                      ) : (
                        <span style={{ color: '#64748b' }}>
                          {settlement.paid_at ? `Paid ${formatDate(settlement.paid_at)}` : 'Paid'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  )
}
