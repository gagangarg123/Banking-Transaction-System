# Phase 5 — Performance Benchmark: Worker Count Comparison

**Test:** `TransactionPerformanceTest` — 50,000 mixed transactions (DEPOSIT/WITHDRAWAL/TRANSFER)
**Setup:** 25 funded accounts, ExecutorService fixed pools, HikariCP pool=10, MySQL 8
**Workload:** `TransactionWorkloadGenerator.mixedWorkload` — same shape for every run

## Results

| Workers | TimeSec | TPS | AvgMs | Success | Failed | Rejected | Balanced | Pool |
|---------|---------|-----|-------|---------|--------|----------|----------|------|
| 1       | 507.15  | 98.59  | 19.63  | 50,000  | 0      | 0        | true     | 0/10 |
| 5       | 232.08  | 215.44 | 27.65  | 50,000  | 0      | 0        | true     | 0/10 |
| 10      | 162.76  | **307.20** | 35.67 | 50,000 | 0   | 0        | true     | 0/10 |
| 20      | 164.80  | 303.40 | 69.06  | 50,000  | 0      | 0        | true     | 0/10 |

## Balance conservation (every run)

```
pool balances -> actual=24999999975.0000 expected=24999999975 nonNegative=true
(d=16667 deposits, w=16667 withdrawals, t=16666 transfers)
```

Exact per-account balances matched expected values — **zero lost updates** under concurrency.

## Analysis — diminishing returns

```
1w  → 5w:   TPS 98  → 215  (+118%)   parallelism helps
5w  → 10w:  TPS 215 → 307  (+43%)    still improving
10w → 20w:  TPS 307 → 303  (-1%)     CEILING — no gain
```

**Peak throughput = 10 workers (307 TPS).**

20 workers added nothing because the bottleneck is the **HikariCP connection pool (10)**, not thread count. Extra threads queue for connections — oversubscription adds overhead without throughput. This is classic diminishing returns: scale threads only until they match available DB connections/CPU.

## Files

- `benchmark-logs/1-worker.txt`
- `benchmark-logs/5-workers.txt`
- `benchmark-logs/10-workers.txt`
- `benchmark-logs/20-workers.txt`
- `TransactionPerformanceTest.txt/.xml` — surefire reports
