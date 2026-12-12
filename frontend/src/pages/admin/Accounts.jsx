import { useEffect, useMemo, useState } from 'react'
import { getAccounts, getCustomers, freezeAccount, unfreezeAccount } from '../../api/client.js'
import { Kpi, Page, Tag, inr } from '../../components/ui.jsx'

const uiStatus = (s) => (s === 'ACTIVE' ? 'Active' : s === 'FROZEN' ? 'Frozen' : s)
const SIZES = [10, 25, 50, 100]
// real customers only — exclude test/demo data
const TEST_EMAIL = /(@t\.com$|@test\.com$|^test|^perf|^conc)/i
const isRealCustomer = (c) => !TEST_EMAIL.test(c.email || '')

export default function Accounts() {
  const [list, setList] = useState([])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [size, setSize] = useState(10)
  const [page, setPage] = useState(0)

  const load = () => {
    Promise.all([getAccounts(), getCustomers()])
      .then(([a, c]) => {
        const realIds = new Set((c || []).filter(isRealCustomer).map((x) => x.id))
        setList((a || []).filter((x) => realIds.has(x.customerId)))
      })
      .catch(() => {})
  }
  useEffect(load, [])

  const filtered = useMemo(() => list.filter((a) => {
    const s = q.trim().toLowerCase()
    const matchQ = !s || a.accountNumber.toLowerCase().includes(s) || (a.customerName || '').toLowerCase().includes(s)
    return matchQ && (status === 'All' || a.status === status)
  }), [list, q, status])

  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const safePage = Math.min(page, pages - 1)
  const rows = filtered.slice(safePage * size, safePage * size + size)

  const toggle = async (a) => {
    try {
      if (a.status === 'ACTIVE') await freezeAccount(a.accountNumber)
      else await unfreezeAccount(a.accountNumber)
      load()
    } catch (e) { alert(e.message) }
  }

  return (
    <Page title="Account" sub="All customer accounts and balances.">
      <div className="grid g4">
        <Kpi k="Total accounts" v={list.length} s="All types" />
        <Kpi k="Active" v={list.filter((a) => a.status === 'ACTIVE').length} s="Can transact" />
        <Kpi k="Frozen" v={list.filter((a) => a.status === 'FROZEN').length} s="Blocked" />
        <Kpi k="Total balance" v={inr(list.reduce((s, a) => s + Number(a.balance || 0), 0))} s="All accounts" />
      </div>
      <div className="card">
        <div className="rep-form" style={{ marginBottom: 12 }}>
          <div className="f" style={{ flex: 1, minWidth: 260 }}>
            <label htmlFor="aq">Search</label>
            <input id="aq" placeholder="Account no. or name…" value={q} style={{ width: '100%' }}
              onChange={(e) => { setQ(e.target.value); setPage(0) }} />
          </div>
          <div className="f">
            <label htmlFor="as">Status</label>
            <select id="as" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}>
              <option>All</option><option>ACTIVE</option><option>FROZEN</option><option>INACTIVE</option>
            </select>
          </div>
          <div className="f">
            <label htmlFor="asz">Rows</label>
            <select id="asz" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0) }}>
              {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>
        <div className="scroll"><table>
          <thead><tr><th>Account no.</th><th>Holder</th><th>Type</th><th className="r">Balance</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((a) => (
            <tr key={a.accountNumber}>
              <td style={{ whiteSpace: 'nowrap', fontSize: 12, letterSpacing: 0 }}>{a.accountNumber}</td><td>{a.customerName}</td><td>{a.accountType}</td>
              <td className="r">{inr(a.balance)}</td><td><Tag s={uiStatus(a.status)} /></td>
              <td className="r"><button className="btn s" onClick={() => toggle(a)}>
                {a.status === 'ACTIVE' ? 'Freeze' : 'Unfreeze'}</button></td>
            </tr>
          ))}</tbody>
        </table></div>
        {filtered.length === 0 && <p className="k">No accounts match your filters.</p>}
        <div className="pager">
          <span className="sub">Page {safePage + 1} of {pages} · {filtered.length} accounts</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn s" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button>
            <button className="btn s" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}>Next</button>
          </div>
        </div>
      </div>
    </Page>
  )
}
