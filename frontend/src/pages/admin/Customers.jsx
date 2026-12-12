import { useEffect, useMemo, useState } from 'react'
import { getCustomers, getAccounts, createCustomer, createAccount, freezeAccount, unfreezeAccount } from '../../api/client.js'
import { Page, Tag, fdate, inr } from '../../components/ui.jsx'

const genAccNo = () => '5' + String(Math.floor(Math.random() * 1e11)).padStart(11, '0')
const blankCust = () => ({ name: '', email: '', phone: '', password: '' })
const blankAcc = () => ({ customerId: '', accountType: 'SAVINGS', balance: '0' })
const toUiStatus = (s) => (s === 'ACTIVE' ? 'Active' : s === 'FROZEN' ? 'Frozen' : s)
const SIZES = [10, 25, 50, 100]
// real customers only — exclude test/demo data from integration tests
const TEST_EMAIL = /(@t\.com$|@test\.com$|^test|^perf|^conc)/i
const isRealCustomer = (c) => !TEST_EMAIL.test(c.email || '')

// ---------- Create CUSTOMER only ----------
function AddCustomer({ onClose, onCreated }) {
  const [f, setF] = useState(blankCust())
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    if (!/^[6-9]\d{9}$/.test(f.phone.replace(/\s/g, ''))) return setErr('Enter a valid 10-digit mobile number.')
    if (f.password.length < 8) return setErr('Password must be at least 8 characters.')
    setErr(''); setBusy(true)
    try {
      const res = await createCustomer({
        name: f.name.trim(), email: f.email.trim(), phone: f.phone,
        password: f.password,
      })
      setCreated(res)
      onCreated?.()
    } catch (x) { setErr(x.message) }
    setBusy(false)
  }

  if (created) return (
    <div className="card">
      <h3>Customer created</h3>
      <div className="lrow"><span className="k">Name</span><span>{created.name}</span></div>
      <div className="lrow"><span className="k">Email</span><span>{created.email}</span></div>
      <div className="lrow"><span className="k">Customer ID</span><b>{created.id}</b></div>
      <p className="sub">Ab is customer ke liye alag se account bana sakte ho.</p>
      <button className="btn p" onClick={onClose}>Done</button>
    </div>
  )

  return (
    <form className="card" onSubmit={submit}>
      <h3>Add customer</h3>
      {err && <div className="alert" role="alert">{err}</div>}
      <div className="row">
        <div className="f"><label htmlFor="n">Full name</label><input id="n" required value={f.name} onChange={set('name')} /></div>
        <div className="f"><label htmlFor="e">Email</label><input id="e" type="email" required value={f.email} onChange={set('email')} /></div>
      </div>
      <div className="row">
        <div className="f"><label htmlFor="m">Mobile</label><input id="m" inputMode="numeric" required value={f.phone} onChange={set('phone')} /></div>
        <div className="f"><label htmlFor="p">Password (min 8 chars)</label><input id="p" required minLength={8} value={f.password} onChange={set('password')} /></div>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button className="btn p" disabled={busy}>{busy ? 'Creating…' : 'Create customer'}</button>
        <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}

// ---------- Create ACCOUNT for existing customer ----------
function AddAccount({ customers, onClose, onCreated }) {
  const [f, setF] = useState(blankAcc())
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    if (!f.customerId) return setErr('Select a customer.')
    if (!(Number(f.balance) >= 0)) return setErr('Opening balance cannot be negative.')
    setErr(''); setBusy(true)
    try {
      const res = await createAccount({
        accountNumber: genAccNo(),
        customerId: Number(f.customerId),
        accountType: f.accountType,
        balance: Number(f.balance) || 0,
      })
      setCreated(res)
      onCreated?.()
    } catch (x) { setErr(x.message) }
    setBusy(false)
  }

  if (created) return (
    <div className="card">
      <h3>Account created</h3>
      <div className="lrow"><span className="k">Account number</span><b>{created.accountNumber}</b></div>
      <div className="lrow"><span className="k">Customer</span><span>{created.customerName}</span></div>
      <div className="lrow"><span className="k">Type</span><span>{created.accountType}</span></div>
      <div className="lrow"><span className="k">Opening balance</span><span>{inr(created.balance)}</span></div>
      <button className="btn p" onClick={onClose}>Done</button>
    </div>
  )

  return (
    <form className="card" onSubmit={submit}>
      <h3>Add account</h3>
      {err && <div className="alert" role="alert">{err}</div>}
      <div className="f"><label htmlFor="c">Customer</label>
        <select id="c" required value={f.customerId} onChange={set('customerId')}>
          <option value="">— select customer —</option>
          {customers.filter(isRealCustomer).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}
        </select>
      </div>
      <div className="row">
        <div className="f"><label htmlFor="t">Account type</label>
          <select id="t" value={f.accountType} onChange={set('accountType')}>
            <option>SAVINGS</option><option>CURRENT</option>
          </select>
        </div>
        <div className="f"><label htmlFor="b">Opening balance (₹)</label><input id="b" inputMode="decimal" required value={f.balance} onChange={set('balance')} /></div>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button className="btn p" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}

export default function Customers() {
  const [customers, setCustomers] = useState([])
  const [accounts, setAccounts]   = useState([])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [size, setSize] = useState(10)
  const [page, setPage] = useState(0)
  const [adding, setAdding] = useState(null)   // 'customer' | 'account' | null

  const load = () => {
    getCustomers().then(setCustomers).catch(() => {})
    getAccounts().then(setAccounts).catch(() => {})
  }
  useEffect(load, [])

  // customer -> all their accounts (one customer can have many)
  const accsByCust = {}
  accounts.forEach((a) => { (accsByCust[a.customerId] ||= []).push(a) })

  // real-only counts for header
  const realCustomers = customers.filter(isRealCustomer)
  const realCustIds = new Set(realCustomers.map((c) => c.id))
  const realAccounts = accounts.filter((a) => realCustIds.has(a.customerId))

  // flatten: one row per (customer, account); real customers only
  const rows = []
  customers.filter(isRealCustomer).forEach((c) => {
    const list = accsByCust[c.id] || []
    if (list.length === 0) rows.push({ ...c, acc: null })
    else list.forEach((a) => rows.push({ ...c, acc: a }))
  })
  // newest customers first — createdAt desc (fallback: id desc)
  rows.sort((a, b) => String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id)))
  const filtered = useMemo(() => rows.filter((r) => {
    const s = q.trim().toLowerCase()
    const matchQ = !s || `${r.name} ${r.email} ${r.phone} ${r.acc?.accountNumber || ''}`.toLowerCase().includes(s)
    return matchQ && (status === 'All' || (r.acc?.status || 'NONE') === status || (status === 'NONE' && !r.acc))
  }), [rows, q, status])

  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const safePage = Math.min(page, pages - 1)
  const pageRows = filtered.slice(safePage * size, safePage * size + size)

  const toggleFreeze = async (acc) => {
    try {
      if (acc.status === 'ACTIVE') await freezeAccount(acc.accountNumber)
      else await unfreezeAccount(acc.accountNumber)
      load()
    } catch (e) { alert(e.message) }
  }

  return (
    <Page title="Customers" sub={`${realCustomers.length} registered customers, ${realAccounts.length} accounts.`}
      action={!adding && (
        <div className="actions">
          <button className="btn p" onClick={() => setAdding('account')}>Add account</button>
          <button className="btn p" onClick={() => setAdding('customer')}>Add customer</button>
        </div>
      )}>
      {adding === 'customer' && <AddCustomer onClose={() => setAdding(null)} onCreated={load} />}
      {adding === 'account' && <AddAccount customers={customers} onClose={() => setAdding(null)} onCreated={load} />}
      <div className="card">
        <div className="rep-form" style={{ marginBottom: 12 }}>
          <div className="f" style={{ flex: 1, minWidth: 260 }}>
            <label htmlFor="cq">Search</label>
            <input id="cq" placeholder="Name, email, phone, account…" value={q} style={{ width: '100%' }}
              onChange={(e) => { setQ(e.target.value); setPage(0) }} />
          </div>
          <div className="f">
            <label htmlFor="cs">Status</label>
            <select id="cs" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}>
              <option>All</option><option>ACTIVE</option><option>FROZEN</option><option>INACTIVE</option><option>NONE</option>
            </select>
          </div>
          <div className="f">
            <label htmlFor="csz">Rows</label>
            <select id="csz" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0) }}>
              {SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>
        <div className="scroll"><table>
          <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Account</th><th>Type</th><th>Balance</th><th>Status</th><th /></tr></thead>
          <tbody>{pageRows.map((r, i) => (
            <tr key={r.acc ? r.acc.accountNumber : 'noacc-' + r.id + '-' + i}>
              <td>{r.name}</td><td>{r.email}</td><td>{r.phone}</td>
              <td>{r.acc?.accountNumber || '—'}</td>
              <td>{r.acc?.accountType || '—'}</td>
              <td>{r.acc ? inr(r.acc.balance) : '—'}</td>
              <td><Tag s={toUiStatus(r.acc?.status)} /></td>
              <td className="r">{r.acc && (
                <button className="btn s" onClick={() => toggleFreeze(r.acc)}>
                  {r.acc.status === 'ACTIVE' ? 'Freeze' : 'Unfreeze'}
                </button>
              )}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {filtered.length === 0 && <p className="k">No customers match your filters.</p>}
        <div className="pager">
          <span className="sub">Page {safePage + 1} of {pages} · {filtered.length} rows</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn s" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>Previous</button>
            <button className="btn s" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}>Next</button>
          </div>
        </div>
      </div>
    </Page>
  )
}
