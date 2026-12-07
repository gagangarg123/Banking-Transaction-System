import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { getAccounts, getAccountTransactions } from '../../api/client.js'
import { findMyAccounts, mapTransaction } from '../../api/mappers.js'
import { Page, Tag, fdate, inr } from '../../components/ui.jsx'

export default function Account() {
  const { user } = useAuth()
  const loc = useLocation()
  const [accounts, setAccounts] = useState([])
  const [selIdx, setSelIdx] = useState(0)
  const [txs, setTxs] = useState([])

  const load = async (a) => {
    if (!a) { setTxs([]); return }
    const raw = await getAccountTransactions(a.accountNumber)
    setTxs((raw || []).map((t) => mapTransaction(t, a.accountNumber)))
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

  // Refetch when user returns to the tab (e.g. after a transfer elsewhere)
  useEffect(() => {
    const onFocus = () => { if (accounts[selIdx]) load(accounts[selIdx]) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [accounts, selIdx])

  const acc = accounts[selIdx] || null
  const switchAccount = (i) => { setSelIdx(i); load(accounts[i]) }

  const today = new Date().toDateString()
  const outToday = txs.filter((t) =>
    t.fromAcc === acc?.accountNumber && t.status === 'Completed' &&
    new Date(t.date).toDateString() === today)
  const usedWd = outToday.filter((t) => t.type === 'WITHDRAWAL').reduce((s, t) => s + t.amount, 0)
  const usedTr = outToday.filter((t) => t.type === 'TRANSFER').reduce((s, t) => s + t.amount, 0)

  const wdLimit = Number(acc?.dailyWithdrawalLimit ?? 0)
  const trLimit = Number(acc?.dailyTransferLimit ?? 50000)
  const status = acc?.status === 'ACTIVE' ? 'Active' : acc?.status === 'FROZEN' ? 'Frozen' : (acc?.status || '')
  const rows = [
    ['Account number', acc?.accountNumber || '—'],
    ['Account type', acc?.accountType || '—'],
    ['Daily withdrawal limit', inr(acc?.dailyWithdrawalLimit ?? 0)],
    ['Daily transfer limit', inr(acc?.dailyTransferLimit ?? 0)],
    ['Opened', acc?.createdAt ? fdate(acc.createdAt) : '—'],
  ]

  return (
    <Page title="Account" sub="Your account details and limits.">
      {accounts.length > 1 && (
        <div className="card" style={{ marginBottom: 14 }}>
          <select value={selIdx} onChange={(e) => switchAccount(Number(e.target.value))} style={{ width: '100%' }} aria-label="Account">
            {accounts.map((a, i) => (
              <option key={a.accountNumber} value={i}>
                {a.accountNumber} ••{String(a.accountNumber).slice(-4)} — {a.accountType || 'Savings'}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid g2">
        <div className="card">
          <h3>{acc?.accountType === 'CURRENT' ? 'Current' : 'Savings'} account <Tag s={status} /></h3>
          {rows.map(([k, v]) => <div className="lrow" key={k}><span className="k">{k}</span><span>{v}</span></div>)}
          <div className="lrow"><span className="k">Balance</span><b>{inr(acc?.balance ?? 0)}</b></div>
        </div>
        <div className="card">
          <h3>Daily limits</h3>
          <div className="lrow" style={{ border: 0, paddingBottom: 6 }}><span className="k">Withdrawal used</span><span>{inr(usedWd)} of {inr(wdLimit)}</span></div>
          <div className="meter" style={{ marginBottom: 14 }}><b style={{ width: Math.min((usedWd / wdLimit) * 100, 100) + '%' }} /></div>
          <div className="lrow" style={{ border: 0, paddingBottom: 6 }}><span className="k">Transfer used</span><span>{inr(usedTr)} of {inr(trLimit)}</span></div>
          <div className="meter"><b style={{ width: Math.min((usedTr / trLimit) * 100, 100) + '%' }} /></div>
          <p className="sub" style={{ marginTop: 12 }}>Share your account number so others can send you money.</p>
        </div>
      </div>
    </Page>
  )
}
