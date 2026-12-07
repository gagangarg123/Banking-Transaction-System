


import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { getCustomers, getAccounts, getAllTransactions } from '../../api/client.js'
import { FlowBars, Page, TxFeed, ftime, inr } from '../../components/ui.jsx'

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }
const isOk = (t) => t.status === 'SUCCESS'
const isBad = (t) => t.status === 'FAILED' || t.status === 'REJECTED'

export default function Dashboard() {
  const { user } = useAuth()
  const [customers, setCustomers] = useState([])
  const [accounts, setAccounts] = useState([])
  const [txs, setTxs] = useState([])
  const [err, setErr] = useState('')

  useEffect(() => {
    Promise.all([getCustomers(), getAccounts(), getAllTransactions()])
      .then(([c, a, t]) => { setCustomers(c || []); setAccounts(a || []); setTxs(t || []) })
      .catch(() => setErr('Could not load data. Check that the server is running and try again.'))
  }, [])

  const sorted = [...txs].sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
  const done = txs.filter(isOk)
  const failed = sorted.filter(isBad)
  const rate = txs.length ? (done.length / txs.length) * 100 : 100
  const value = done.reduce((s, t) => s + Number(t.amount || 0), 0)
  const frozen = accounts.filter((a) => a.status === 'FROZEN').length
  const deposits = accounts.reduce((s, a) => s + Number(a.balance || 0), 0)
  const names = Object.fromEntries(accounts.map((a) => [a.accountNumber, a.customerName]))

  const todayTx = txs.filter((t) => new Date(t.timestamp).toDateString() === new Date().toDateString())
  const todayDone = todayTx.filter(isOk)
  const todayFailed = todayTx.filter(isBad)
  const todayValue = todayDone.reduce((s, t) => s + Number(t.amount || 0), 0)
  const todayRate = todayTx.length ? (todayDone.length / todayTx.length) * 100 : 100
  const week = [...Array(7)].map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - 6 + i)
    const day = txs.filter((t) => new Date(t.timestamp).toDateString() === d.toDateString())
    return [d.toLocaleDateString('en-IN', { weekday: 'short' }), day.filter(isOk).length, day.filter(isBad).length]
  })
  const mix = [['Transfers', 'TRANSFER'], ['Deposits', 'DEPOSIT'], ['Withdrawals', 'WITHDRAWAL']]
    .map(([label, k]) => [label, txs.filter((t) => t.type === k).length])
  const today_s = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <Page title="Dashboard" sub={`${greeting()}, ${user.name.split(' ')[0]}. ${today_s}.`} action={
      <div className="actions">
        <Link className="btn" to="/admin/reports">Reports</Link>
        <Link className="btn p" to="/admin/customers">Manage customers</Link>
      </div>}>

      {err && <div className="alert" role="alert">{err}</div>}

      <div className="grid g4">
        <div className="card">
          <div className="k">Total customers</div>
          <div className="big bigger">{customers.length}</div>
          <div className="sub">Registered customers</div>
        </div>
        <div className="card">
          <div className="k">Total accounts</div>
          <div className="big bigger">{accounts.length}</div>
          <div className="sub">{frozen} frozen</div>
        </div>
        <div className="card">
          <div className="k">Total balance</div>
          <div className="big" style={{ fontSize: 'clamp(15px, 1.8vw, 24px)', whiteSpace: 'nowrap' }}>{inr(deposits)}</div>
          <div className="sub">Sum across all accounts</div>
        </div>
        <div className="card">
          <div className="k">Total transactions</div>
          <div className="big bigger">{txs.length}</div>
          <div className="sub">{done.length} successful · {failed.length} failed</div>
        </div>
      </div>

      <div className="grid g21">
        <div className="card">
          <h3>Transactions, last 7 days</h3>
          <FlowBars data={week} labels={['Completed', 'Failed']} fmt={(n) => n + ' transactions'} bad />
        </div>
        <div className="card">
          <h3>Transaction mix</h3>
          {mix.map(([label, n]) => (
            <div key={label} style={{ marginBottom: 14 }}>
              <div className="lrow" style={{ border: 0, padding: '0 0 6px' }}><span>{label}</span><b>{n}</b></div>
              <div className="meter"><b style={{ width: (n / Math.max(txs.length, 1)) * 100 + '%' }} /></div>
            </div>
          ))}
          <p className="sub" style={{ margin: 0 }}>{txs.length} transactions in total</p>
        </div>
      </div>

      <div className="grid g4">
        <div className="card hero">
          <div className="k">Transactions today</div>
          <div className="big bigger">{todayTx.length}</div>
          <div className="sub">{todayDone.length} completed · {todayFailed.length} failed</div>
        </div>
        <div className="card">
          <div className="k">Value today</div>
          <div className="big">{inr(todayValue)}</div>
          <div className="sub">Processed today</div>
        </div>
        <div className="card">
          <div className="k">Success rate today</div>
          <div className="big">{todayRate.toFixed(1)}%</div>
          <div className="meter" style={{ margin: '6px 0 4px' }}><b style={{ width: todayRate + '%' }} /></div>
          <div className="sub">{todayFailed.length} failed today</div>
        </div>
        <div className="card">
          <div className="k">Active accounts</div>
          <div className="big">{accounts.length - frozen}</div>
          <div className="sub">of {accounts.length} total</div>
        </div>
      </div>

      <div className="grid g21">
        <div className="card">
          <h3>Recent transactions <Link className="lnk" to="/admin/transactions">View all</Link></h3>
          <TxFeed rows={sorted.slice(0, 7)} names={names} />
        </div>
        <div className="card">
          <h3>Needs attention <Link className="lnk" to="/admin/failed">View failures</Link></h3>
          <div className="lrow"><span className="k">Failed or rejected</span><b className={failed.length ? 'dn' : ''}>{failed.length}</b></div>
          <div className="lrow"><span className="k">Successful</span><b>{done.length}</b></div>
          <div className="lrow"><span className="k">Frozen accounts</span><b>{frozen}</b></div>
          <div className="lrow"><span className="k">Total balance</span><b>{inr(deposits)}</b></div>
          {failed.slice(0, 3).map((t) => (
            <div className="lrow" key={t.transactionId}>
              <div><div>{t.message || t.status}</div><div className="sub">{ftime(t.timestamp)}</div></div>
              <span className="dn">{inr(t.amount)}</span>
            </div>
          ))}
          {failed.length === 0 && <p className="k" style={{ margin: '10px 0 0' }}>No failed transactions.</p>}
        </div>
      </div>
    </Page>
  )
}
