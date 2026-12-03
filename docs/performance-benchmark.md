# Performance Benchmark — 50,000-Transaction MySQL Run

Related evidence: `transaction (1)/transaction/evidence/phase-5-performance/` (benchmark-results.md, benchmark-logs/, Surefire reports)

## 1. Benchmark Overview

### Why performance testing matters

A banking system must preserve ACID correctness (pessimistic locking, balance checks, audit logging) without collapsing under concurrent traffic. Measuring throughput across increasing worker counts shows where the system scales and where contention begins.

### Workload design

From `TransactionPerformanceTest` + `TransactionWorkloadGenerator`:

- **50,000 transactions** per run — satisfies the >= 50k scale requirement and exercises JVM warmup, HikariCP pool behaviour and MySQL commit/lock contention.
- **Deterministic mixed workload** — deposits, withdrawals and transfers in ~1/3 proportions (16,667 / 16,667 / 16,666), ₹10 amount, unique `LOAD-M-<uuid>` transaction IDs.
- **25 funded accounts** — each starts at ₹999,999,999 with high daily limits, so the benchmark measures throughput, not business rejections.
- **Happy path by design** — failure scenarios are covered separately by rollback/idempotency/concurrency tests.
- **Real code path** — every task calls the same `TransactionService` methods as the REST API (no bypassed persistence).
- **Bounded ExecutorService** — `ExecutorServiceFactory.createExecutor(workers)` fixed thread pool per run.

## 2. Benchmark Results

Measured on the same machine, clean database, HikariCP `maximum-pool-size=10`, each run followed by automatic `@AfterAll` cleanup.

| Workers | Time (s) | TPS | Avg ms | Success | Failed | Balanced |
|---|---|---|---|---|---|---|
| 1  | 507.15 | 98.59  | 19.63 | 50,000 | 0 | true |
| 5  | 232.08 | 215.44 | 27.65 | 50,000 | 0 | true |
| 10 | 162.76 | **307.20** | 35.67 | 50,000 | 0 | true |
| 20 | 164.80 | 303.40 | 69.06 | 50,000 | 0 | true |

**Balance conservation** verified after every run:

```
pool balances -> actual=24999999975.0000 expected=24999999975 nonNegative=true
(d=16667 deposits, w=16667 withdrawals, t=16666 transfers)
```

Exact per-account balances matched the expected deltas — zero lost updates under concurrency.

## 3. Performance Analysis

### 1 → 5 workers

TPS 98.59 → 215.44 (**+118%**). Parallel threads overlap DB round-trips and commits instead of serializing — clear parallelism gain.

### 5 → 10 workers

TPS 215.44 → 307.20 (**+43%**). Still improving; at 10 workers the thread count matches the HikariCP pool size, so every worker can hold a connection.

### 10 → 20 workers

TPS 307.20 → 303.40 (**−1.2%**), avg latency nearly doubled (35.67 → 69.06 ms). Throughput did **not** improve — diminishing returns.

### Why 10 workers peaked

`spring.datasource.hikari.maximum-pool-size=10`. At 20 workers, only 10 threads can hold connections at once; the other 10 queue for a connection, adding wait and scheduling overhead without adding database concurrency. This is classic **oversubscription** — worker count beyond the connection pool ceiling produces no throughput gain.

## 4. Bottleneck Analysis

**Confirmed bottleneck:** HikariCP connection pool (10 connections) — evidenced by the flat 10→20 worker curve and doubled average latency.

**Additional plausible contributors (not directly measured):**

- Row-level `FOR UPDATE` contention across the 25-account pool, especially transfers locking two rows.
- JVM/OS context-switching overhead at 20 threads.
- MySQL InnoDB commit/fsync serialization.
- GC pressure from 50k short-lived tasks.

## 5. Measurement Limitations

- TPS is client-side (submission-to-completion), not server-side percentile latency — p50/p95/p99 not captured.
- HikariCP pool metrics observed via pool logs (`pool 0/10`), not sampled MXBeans.
- No MySQL internal counters (`performance_schema`, `SHOW ENGINE INNODB STATUS`) captured during runs.
- Runs executed on a local dev machine — absolute numbers will differ on server hardware, but the scaling shape (peak at pool size) is the transferable finding.

## 6. Conclusion

For the current configuration, **10 worker threads is optimal — 307.20 TPS, 50,000 transactions in ~163 s, zero failures, exact balance conservation**. Adding workers beyond the connection-pool size does not improve throughput; the database connection pool is the ceiling. To scale further, increase `maximum-pool-size` (and corresponding MySQL `max_connections`) and/or shard accounts to reduce row-lock contention.
