import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { getAccounts, getAccountTransactions } from '../../api/client.js'
import { findMyAccounts, mapTransaction } from '../../api/mappers.js'
import { Page, TxTable } from '../../components/ui.jsx'

export default function Transactions() {
  const { user } = useAuth()
  const loc = useLocation()
  const [accounts, setAccounts] = useState([])
  const [selIdx, setSelIdx] = useState(0)
  const [rows, setRows] = useState([])
  const [accNo, setAccNo] = useState('')
  const [q, setQ] = useState('')
  const [type, setType] = useState('All')
  const [status, setStatus] = useState('All')

  const load = async (a) => {
    if (!a) return
    setAccNo(a.accountNumber)
    const raw = await getAccountTransactions(a.accountNumber)
    setRows((raw || []).map((t) => mapTransaction(t, a.accountNumber)))
  }

  useEffect(() => {
    if (!user?.customerId) return
    findMyAccounts(getAccounts, user.customerId).then((list) => {
      setAccounts(list || [])
      const pre = loc.state?.acc
      const idx = pre ? list.findIndex((a) => a.accountNumber === pre) : -1
      const pick = idx >= 0 ? idx : 0
      setSelIdx(pick)
      if (list?.length) load(list[pick])
    }).catch(() => {})
  }, [user])

  const switchAccount = (i) => { setSelIdx(i); load(accounts[i]) }

  const filtered = rows.filter((t) => {
    const out = t.fromAcc === accNo
    const text = `${t.id} ${t.fromName} ${t.toName} ${t.remarks}`.toLowerCase()
    return text.includes(q.toLowerCase()) && (type === 'All' || (type === 'Sent') === out) && (status === 'All' || t.status === status)
  })

  return (
    <Page title="Transactions" sub="Everything you sent and received.">
      <div className="card">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
          {accounts.length > 1 && (
            <div className="f" style={{ minWidth: 200 }}>
              <label htmlFor="tacc">Account</label>
              <select id="tacc" value={selIdx} onChange={(e) => switchAccount(Number(e.target.value))}>
                {accounts.map((a, i) => (
                  <option key={a.accountNumber} value={i}>
                    {a.accountNumber} ••{String(a.accountNumber).slice(-4)} — {a.accountType || 'Savings'}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="f" style={{ flex: 1, minWidth: 180 }}>
            <label htmlFor="tq">Search</label>
            <input id="tq" placeholder="Reference or name" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="f">
            <label htmlFor="tty">Direction</label>
            <select id="tty" value={type} onChange={(e) => setType(e.target.value)}>
              <option>All</option><option>Sent</option><option>Received</option>
            </select>
          </div>
          <div className="f">
            <label htmlFor="tst">Status</label>
            <select id="tst" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option>All</option><option>Completed</option><option>Failed</option><option>Rejected</option>
            </select>
          </div>
        </div>
        <TxTable rows={filtered} me={accNo} />
      </div>
    </Page>
  )
}
