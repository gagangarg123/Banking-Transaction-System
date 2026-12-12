import { useEffect, useMemo, useState } from 'react'
import { getFailedRows } from '../../api/client.js'
import { Kpi, Page, Tag, ftime, inr } from '../../components/ui.jsx'

const SIZES = [10, 25, 50, 100]
// real failures only — exclude test/perf transaction IDs
const TEST_TXN = /^(TEST|TXN-TEST|IDEM|ROLL|RET|PERF|LOAD|CONC|SEED)/i
const isRealFail = (t) => !TEST_TXN.test(t.transactionId || '')
const pretty = (s) => String(s || 'Unknown').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())

export default function Failed() {
  const [failed, setFailed] = useState([])
  const [q, setQ] = useState('')
  const [size, setSize] = useState(10)
  const [page, setPage] = useState(0)

  useEffect(() => {
    getFailedRows()
      .then((rows) => setFailed((rows || []).filter(isRealFail)))
      .catch(() => {})
  }, [])

  // search by account number OR transaction reference
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return failed
    return failed.filter((t) =>
      (t.accountNumber || '').toLowerCase().includes(s) ||
      (t.transactionId || '').toLowerCase().includes(s))
  }, [failed, q])

  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const safePage = Math.min(page, pages - 1)
  const rows = filtered.slice(safePage * size, safePage * size + size)

  const count = (cat) => failed.filter((t) => t.errorCategory === cat).length

  return (
    <Page title="Failed transactions" sub="Persisted failures from failed_transaction — account, reason and thread.">
      <div className="grid g4">
        <Kpi k="Failed" v={failed.length} s="Total" />
        <Kpi k="Insufficient balance" v={count('INSUFFICIENT_BALANCE')} s="Needs customer action" />
        <Kpi k="Account issues" v={count('ACCOUNT_NOT_FOUND') + count('ACCOUNT_INACTIVE')} s="Account state" />
        <Kpi k="Limit / other" v={failed.length - count('INSUFFICIENT_BALANCE') - count('ACCOUNT_NOT_FOUND') - count('ACCOUNT_INACTIVE')} s="Limits, duplicates, invalid" />
      </div>

      <div className="card">
        <div className="rep-form" style={{ marginBottom: 12 }}>
          <div className="f">
            <label htmlFor="fq">Account number / Reference</label>
            <input id="fq" placeholder="Search account or TXN id…" value={q}
              onChange={(e) => { setQ(e.target.value); setPage(0) }} />
          </div>
          <div className="f">
            <label htmlFor="psz">Rows per page</label>
            <select id="psz" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0) }}>
              {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? <p className="k">No failed transactions{q ? ' matching your search' : ''}.</p> : (
          <>
            <div className="scroll"><table>
              <thead><tr><th>Reference</th><th>Operation</th><th>Account</th><th>Reason</th><th>Thread</th><th>Time</th><th className="r">Amount</th></tr></thead>
              <tbody>{rows.map((t) => (
                <tr key={t.id}>
                  <td>{t.transactionId}</td>
                  <td>{t.operation || '—'}</td>
                  <td>{t.accountNumber || '—'}</td>
                  <td>{pretty(t.errorCategory)}{t.errorMessage ? ` — ${t.errorMessage}` : ''}</td>
                  <td>{t.threadName || '—'}</td>
                  <td>{ftime(t.createdAt)}</td>
                  <td className="r">{inr(t.amount)}</td>
                </tr>
              ))}</tbody>
            </table></div>
            <div className="pager">
              <span className="sub">Page {safePage + 1} of {pages} · {filtered.length} rows</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn s" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button>
                <button className="btn s" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}>Next</button>
              </div>
            </div>
          </>
        )}
      </div>
    </Page>
  )
}
