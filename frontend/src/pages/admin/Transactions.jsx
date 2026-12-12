import { useEffect, useMemo, useState } from 'react'
import { getAllTransactions } from '../../api/client.js'
import { Page, TxTable } from '../../components/ui.jsx'
import { mapTransaction } from '../../api/mappers.js'

const SIZES = [10, 25, 50, 100]
// real transactions only — exclude test/perf transaction IDs
const TEST_TXN = /^(TEST|TXN-TEST|IDEM|ROLL|RET|PERF|LOAD|CONC|SEED)/i
const isRealTxn = (t) => !TEST_TXN.test(t.transactionId || t.id || '')

export default function Transactions() {
  const [txs, setTxs] = useState([])
  const [q, setQ] = useState('')
  const [type, setType] = useState('All')
  const [status, setStatus] = useState('All')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [size, setSize] = useState(25)
  const [page, setPage] = useState(0)

  useEffect(() => {
    getAllTransactions()
      .then((list) => setTxs((list || []).filter(isRealTxn).map((t) => mapTransaction(t, ''))))
      .catch(() => {})
  }, [])

  const filtered = useMemo(() => txs.filter((t) => {
    const text = `${t.id} ${t.fromAcc} ${t.toAcc} ${t.reason}`.toLowerCase()
    const dir = type === 'Sent' ? t.fromAcc : type === 'Received' ? t.toAcc : true
    const d = t.date ? new Date(t.date) : null
    const day = d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` : ''
    const inRange = (!from || day >= from) && (!to || day <= to)
    return text.includes(q.toLowerCase()) && dir && inRange && (status === 'All' || t.status === status)
  }), [txs, q, type, status, from, to])

  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const safePage = Math.min(page, pages - 1)
  const rows = filtered.slice(safePage * size, safePage * size + size)

  return (
    <Page title="Transactions" sub="All transactions across every account.">
      <div className="card">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
          <div className="f" style={{ flex: 1, minWidth: 180 }}>
            <label htmlFor="aq">Search</label>
            <input id="aq" placeholder="Reference or account number" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} />
          </div>
          <div className="f">
            <label htmlFor="aty">Type</label>
            <select id="aty" value={type} onChange={(e) => { setType(e.target.value); setPage(0) }}>
              <option>All</option><option>DEPOSIT</option><option>WITHDRAWAL</option><option>TRANSFER</option>
            </select>
          </div>
          <div className="f">
            <label htmlFor="ast">Status</label>
            <select id="ast" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}>
              <option>All</option><option>Completed</option><option>Failed</option><option>Rejected</option>
            </select>
          </div>
          <div className="f">
            <label htmlFor="af">From</label>
            <input id="af" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0) }} />
          </div>
          <div className="f">
            <label htmlFor="at">To</label>
            <input id="at" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0) }} />
          </div>
          <div className="f">
            <label htmlFor="asz">Rows</label>
            <select id="asz" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0) }}>
              {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>
        <TxTable rows={rows} me="" admin />
        <div className="pager">
          <span className="sub">Page {safePage + 1} of {pages} · {filtered.length} transactions</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn s" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button>
            <button className="btn s" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}>Next</button>
          </div>
        </div>
      </div>
    </Page>
  )
}
