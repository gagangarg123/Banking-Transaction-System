import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { getAccounts } from '../../api/client.js'
import { findMyAccounts } from '../../api/mappers.js'
import { Empty, Page, inr } from '../../components/ui.jsx'

const TYPE_LABEL = { SAVINGS: 'Savings', CURRENT: 'Current' }
const mask = (n) => '•••• ' + String(n || '').slice(-4)

function AccountCard({ a, onAction }) {
  const active = a.status === 'ACTIVE'
  return (
    <div onClick={() => onAction('details', a)} style={{
      border: '1px solid #e2e8f0', borderRadius: 12, padding: 18,
      background: '#fff', display: 'flex', flexDirection: 'column', gap: 10,
      cursor: 'pointer', transition: 'box-shadow .15s, border-color .15s',
    }}
      onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 4px 14px rgba(0,0,0,.08)'; e.currentTarget.style.borderColor = 'var(--acc)' }}
      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; e.currentTarget.style.borderColor = '#e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <b style={{ fontSize: 15 }}>{TYPE_LABEL[a.accountType] || a.accountType || 'Account'}</b>
      </div>
      <div className="sub">{mask(a.accountNumber)}</div>
      <div style={{ fontSize: 26, fontWeight: 800 }}>{inr(a.balance ?? 0)}</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
        <button className="btn s" onClick={() => onAction('transactions', a)}>Transactions</button>
        <button className="btn s" style={{ background: 'var(--acc)', color: '#fff', borderColor: 'var(--acc)' }}
          disabled={!active} onClick={() => onAction('deposit', a)}>Deposit</button>
        <button className="btn s" style={{ color: 'var(--acc)', borderColor: 'var(--acc)', background: 'var(--accbg)' }}
          disabled={!active} onClick={() => onAction('withdraw', a)}>Withdraw</button>
      </div>
    </div>
  )
}

export default function MyAccounts() {
  const { user } = useAuth()
  const nav = useNavigate()
  const [accounts, setAccounts] = useState([])
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!user?.customerId) return
    findMyAccounts(getAccounts, user.customerId)
      .then((list) => setAccounts(list || []))
      .catch(() => setErr('Could not load your accounts.'))
  }, [user])

  const act = (kind, a) => {
    if (kind === 'details') nav('/customer/account', { state: { acc: a.accountNumber } })
    else if (kind === 'transactions') nav('/customer/transactions', { state: { acc: a.accountNumber } })
    else nav('/customer/dashboard', { state: { acc: a.accountNumber, form: kind } })
  }

  return (
    <Page title="My Accounts" sub="All accounts assigned to you.">
      {err && <div className="alert" role="alert">{err}</div>}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <h3 style={{ margin: 0 }}>Assigned Accounts ({accounts.length})</h3>
        </div>
        <hr style={{ border: 0, borderTop: '1px solid #e2e8f0', margin: '10px 0 16px' }} />
        {accounts.length === 0 && !err ? <Empty text="No accounts assigned yet." /> : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 16,
          }}>
            {accounts.map((a) => <AccountCard key={a.accountNumber} a={a} onAction={act} />)}
          </div>
        )}
      </div>
    </Page>
  )
}
