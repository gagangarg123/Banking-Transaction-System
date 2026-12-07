

import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { getAccounts, getAccount, getAccountTransactions, doDeposit, doWithdraw } from '../../api/client.js'
import { findMyAccounts, mapTransaction } from '../../api/mappers.js'
import { ActivityList, FlowBars, Page, Tag, inr } from '../../components/ui.jsx'

const newTxnId = () => 'TXN-' + Date.now() + '-' + Math.floor(Math.random() * 1000)
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }
const sum = (a) => a.reduce((s, t) => s + t.amount, 0)

export default function Dashboard() {
  const { user } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [acc, setAcc] = useState(null)
  const [accounts, setAccounts] = useState([])
  const [selIdx, setSelIdx] = useState(0)
  const [txs, setTxs] = useState([])
  const [names, setNames] = useState({})
  const [form, setForm] = useState(null)        // 'deposit' | 'withdraw' | null
  const [amount, setAmount] = useState('')
  const [msg, setMsg] = useState('')
  const [loadErr, setLoadErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = async (a) => {
    if (!a) return
    const raw = await getAccountTransactions(a.accountNumber)
    setTxs((raw || []).map((t) => mapTransaction(t, a.accountNumber)))
    setAcc(await getAccount(a.accountNumber))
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
      if (loc.state?.form === 'deposit' || loc.state?.form === 'withdraw') openForm(loc.state.form)
    })
      .catch(() => setLoadErr('Could not load your account. Check that the server is running and try again.'))
  }, [user])

  // Refetch when returning to the tab (e.g. after a transfer on another page)
  useEffect(() => {
    const onFocus = () => { if (acc) load(acc) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [acc])

  const switchAccount = (i) => { setSelIdx(i); load(accounts[i]) }

  const no = acc?.accountNumber

  // people you recently sent money to
  const recipients = []
  txs.forEach((t) => { if (t.type === 'TRANSFER' && t.fromAcc === no && t.toAcc && !recipients.includes(t.toAcc)) recipients.push(t.toAcc) })
  const top = recipients.slice(0, 4)
  useEffect(() => {
    top.forEach((a) => getAccount(a).then((x) => setNames((n) => ({ ...n, [a]: x.customerName }))).catch(() => {}))
  }, [txs])

  const openForm = (kind) => { setForm(kind); setMsg(''); setAmount('') }

  const submit = async (e) => {
    e.preventDefault()
    const amt = Number(amount)
    if (!(amt > 0)) return setMsg('Enter an amount greater than zero.')
    setBusy(true); setMsg('')
    try {
      const body = {
        transactionId: newTxnId(),
        type: form === 'deposit' ? 'DEPOSIT' : 'WITHDRAWAL',
        amount: amt,
        ...(form === 'deposit' ? { destinationAccount: no } : { sourceAccount: no }),
      }
      const res = form === 'deposit' ? await doDeposit(body) : await doWithdraw(body)
      if (res.status !== 'SUCCESS') throw new Error(res.message || 'Transaction failed')
      setMsg(`${form === 'deposit' ? 'Deposit' : 'Withdrawal'} of ${inr(amt)} successful.`)
      setForm(null); setAmount('')
      await load(acc)
    } catch (x) { setMsg(x.message) }
    setBusy(false)
  }

  const copy = () => {
    navigator.clipboard?.writeText(no || '')
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }

  const done = txs.filter((t) => t.status === 'Completed')
  const month = (t) => { const d = new Date(t.date), n = new Date(); return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear() }
  const isIn = (t) => t.toAcc === no && t.fromAcc !== no
  const isOut = (t) => t.fromAcc === no
  const moneyIn = sum(done.filter((t) => isIn(t) && month(t)))
  const moneyOut = sum(done.filter((t) => isOut(t) && month(t)))
  const failedCount = txs.filter((t) => t.status !== 'Completed').length

  const week = [...Array(7)].map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - 6 + i)
    const day = done.filter((t) => new Date(t.date).toDateString() === d.toDateString())
    return [d.toLocaleDateString('en-IN', { weekday: 'short' }), sum(day.filter(isIn)), sum(day.filter(isOut))]
  })

  const today = new Date().toDateString()
  const usedToday = sum(done.filter((t) => t.type === 'TRANSFER' && isOut(t) && new Date(t.date).toDateString() === today))
  const limit = Number(acc?.dailyTransferLimit ?? 200000)
  const status = acc?.status === 'ACTIVE' ? 'Active' : acc?.status === 'FROZEN' ? 'Frozen' : ''
  const today_s = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <Page title="Dashboard" sub={`${greeting()}, ${user.name.split(' ')[0]}. ${today_s}.`} action={
      <div className="actions">
        <button className="btn dep" onClick={() => openForm('deposit')}>Deposit</button>
        <button className="btn wd" onClick={() => openForm('withdraw')}>Withdraw</button>
        <Link className="btn p" to="/customer/transfer">New transfer</Link>
      </div>}>

      {loadErr && <div className="alert" role="alert">{loadErr}</div>}
      {!form && msg && <div className="alert info" role="status">{msg}</div>}

      <div className="grid g211">
        <div className="card hero">
          {accounts.length > 1 && (
            <select value={selIdx} onChange={(e) => switchAccount(Number(e.target.value))} style={{ marginBottom: 8, width: '100%' }}>
              {accounts.map((a, i) => (
                <option key={a.accountNumber} value={i}>
                  {a.accountNumber} ••{String(a.accountNumber).slice(-4)} — {a.accountType || 'Savings'}
                </option>
              ))}
            </select>
          )}
          <div className="k">Available balance</div>
          <div className="big bigger">{inr(acc?.balance ?? 0)}</div>
          <div className="sub">Savings ••{(no || '').slice(-4)} {status && '· ' + status}</div>
          <div className="hero-foot">
            <span className="sub">{no || '—'}</span>
            <button className="copy" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
        </div>
        <div className="card">
          <div className="k">Money in this month</div>
          <div className="big">{inr(moneyIn)}</div>
          <div className="sub up">Credits received</div>
        </div>
        <div className="card">
          <div className="k">Money out this month</div>
          <div className="big">{inr(moneyOut)}</div>
          <div className="sub">Transfers and withdrawals</div>
        </div>
      </div>

      {form && (
        <form className="card" style={{ maxWidth: 480, margin: '14px 0' }} onSubmit={submit}>
          <h3>{form === 'deposit' ? 'Deposit money' : 'Withdraw money'}</h3>
          {msg && <div className="alert" role="alert">{msg}</div>}
          <div className="f">
            <label htmlFor="amt">Amount (₹)</label>
            <input id="amt" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="lrow"><span className="k">Account</span><span>{no} – {inr(acc?.balance ?? 0)}</span></div>
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
            <button className="btn p" disabled={busy}>{busy ? 'Processing…' : 'Confirm ' + form}</button>
            <button type="button" className="btn" onClick={() => setForm(null)} disabled={busy}>Cancel</button>
          </div>
        </form>
      )}

      <div className="grid g21">
        <div className="card">
          <h3>Money in and out, last 7 days</h3>
          <FlowBars data={week} />
        </div>
        <div className="card">
          <h3>Account <Tag s={status || 'Active'} /></h3>
          <div className="lrow"><span className="k">Type</span><span>{acc?.accountType || 'Savings'}</span></div>
          <div className="lrow"><span className="k">Failed or rejected</span><span className={failedCount ? 'dn' : ''}>{failedCount}</span></div>
          <div style={{ marginTop: 12 }}>
            <div className="lrow" style={{ border: 0, padding: '0 0 6px' }}><span className="k">Daily transfer limit</span><span>{inr(usedToday)} / {inr(limit)}</span></div>
            <div className="meter"><b style={{ width: Math.min((usedToday / limit) * 100, 100) + '%' }} /></div>
          </div>
        </div>
      </div>

      {accounts.length > 1 && (
        <div className="card" style={{ margin: '14px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>My Accounts</h3>
            <Link className="lnk" to="/customer/my-accounts">View all</Link>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            {(accounts.length > 4 ? accounts.slice(0, 2) : accounts).map((a) => (
              <div key={a.accountNumber} style={{
                border: '1px solid var(--line)', borderRadius: 10, padding: '12px 14px',
                background: 'var(--bg)',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <b style={{ fontSize: 13 }}>{a.accountType === 'CURRENT' ? 'Current' : 'Savings'}</b>
                  {a.accountNumber === no && <span className="sub" style={{ fontSize: 11 }}>Viewing</span>}
                </div>
                <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>•••• {String(a.accountNumber).slice(-4)}</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{inr(a.balance ?? 0)}</div>
              </div>
            ))}
            {accounts.length > 4 && (
              <Link to="/customer/my-accounts" style={{
                border: '1px dashed var(--line)', borderRadius: 10, padding: '12px 14px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                textDecoration: 'none', color: 'var(--acc)', fontWeight: 600, fontSize: 13,
              }}>
                +{accounts.length - 2} more
              </Link>
            )}
          </div>
        </div>
      )}

      <div className="grid g21">
        <div className="card">
          <h3>Recent activity <Link className="lnk" to="/customer/transactions">View all</Link></h3>
          <ActivityList rows={txs.slice(0, 5)} me={no} />
        </div>
        <div className="card">
          <h3>Send money</h3>
          {top.length === 0
            ? <p className="k">People you send money to will appear here.</p>
            : (
              <div className="people">
                {top.map((a) => (
                  <button key={a} className="person" onClick={() => nav('/customer/transfer?to=' + a)}>
                    <span className="pav">{(names[a] || a).slice(0, 1).toUpperCase()}</span>
                    <span>{names[a] ? names[a].split(' ')[0] : '••' + a.slice(-4)}</span>
                  </button>
                ))}
              </div>
            )}
          <Link className="btn p wide" style={{ textAlign: 'center', marginTop: 14 }} to="/customer/transfer">Send to a new account</Link>
        </div>
      </div>
    </Page>
  )
}
