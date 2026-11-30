package com.banking.transaction.service;

import com.banking.transaction.config.ExecutorServiceFactory;
import com.banking.transaction.dto.TransactionRequest;
import com.banking.transaction.dto.TransactionResponse;
import com.banking.transaction.models.Account;
import com.banking.transaction.models.Customer;
import com.banking.transaction.repository.AccountRepository;
import com.banking.transaction.repository.CustomerRepository;
import com.banking.transaction.util.TransactionWorkloadGenerator;
import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.LongAdder;

@SpringBootTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TransactionPerformanceTest {

    @Autowired TransactionService transactionService;
    @Autowired AccountRepository accountRepository;
    @Autowired CustomerRepository customerRepository;
    @Autowired ExecutorServiceFactory executorFactory;
    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbcTemplate;
    
    private static final int TOTAL_TXNS = 50000;             // spec: >= 50,000
    private static final BigDecimal AMOUNT = new BigDecimal("10");
    private static final int[] WORKER_COUNTS = {1, 5, 10, 20};
    private static final int POOL_SIZE = 25;                  // accounts to spread locks across
    private List<String> pool = new ArrayList<>();
    private BigDecimal poolInitEach;
    // balances at the start of the current run — updated after each validation
    // so multiple benchmarks in one JVM don't see accumulated balances as errors
    private Map<String, BigDecimal> baselineBalances = new HashMap<>();

    @BeforeAll
    void setup() {
        String u = String.valueOf(System.currentTimeMillis());
        Customer c = new Customer("Perf", "perf-" + u + "@t.com", "0");
        c.setPassword("test123");
        customerRepository.save(c);

        poolInitEach = new BigDecimal("999999999");
        for (int i = 0; i < POOL_SIZE; i++) {
            String num = "PF" + u + "-" + i;
            save(num, c, poolInitEach);
            pool.add(num);
            baselineBalances.put(num, poolInitEach);
        }
    }

    // Auto-cleanup: remove all perf-test rows so the DB stays clean for the next run.
    // Order matters — child rows (transactions/audit) before parent (accounts/customers).
    @AfterAll
    void cleanup() {
        jdbcTemplate.update("DELETE FROM transaction_audit WHERE transaction_id LIKE 'LOAD-M-%' OR transaction_id LIKE 'BATCH-%'");
        jdbcTemplate.update("DELETE FROM bank_transactions WHERE transaction_id LIKE 'LOAD-M-%' OR transaction_id LIKE 'BATCH-%'");
        jdbcTemplate.update("DELETE FROM failed_transaction WHERE transaction_id LIKE 'LOAD-M-%' OR transaction_id LIKE 'BATCH-%'");
        jdbcTemplate.update("DELETE FROM account WHERE account_number LIKE 'PF%'");
        jdbcTemplate.update("DELETE FROM customers WHERE email LIKE 'perf-%@t.com'");
        System.out.println("   cleanup -> perf test data removed");
    }

    private void save(String num, Customer c, BigDecimal bal) {
        Account a = new Account();
        a.setAccountNumber(num);
        a.setCustomer(c);
        a.setBalance(bal);
        a.setStatus(Account.AccountStatus.ACTIVE);
        a.setAccountType(Account.AccountType.SAVINGS);
        a.setDailyWithdrawalLimit(new BigDecimal("999999999"));
        a.setDailyTransferLimit(new BigDecimal("999999999"));
        accountRepository.save(a);
    }

    // ---------------- benchmark ----------------

    private void runBenchmark(int workers) throws Exception {
        // Fresh workload per run — same shape, unique IDs (UUID inside generator)
        List<TransactionRequest> requests =
                TransactionWorkloadGenerator.mixedWorkload(pool, TOTAL_TXNS, AMOUNT);

        ExecutorService executor = executorFactory.createExecutor(workers);
        AtomicInteger success = new AtomicInteger();
        AtomicInteger failed  = new AtomicInteger();
        AtomicInteger rejected = new AtomicInteger();
        LongAdder totalNanos  = new LongAdder();

        long start = System.nanoTime();
        List<Future<?>> futures = new CopyOnWriteArrayList<>();
        for (TransactionRequest req : requests) {
            futures.add(executor.submit(() -> {
                long t0 = System.nanoTime();
                try {
                    TransactionResponse res = dispatch(req);
                    totalNanos.add(System.nanoTime() - t0);
                    switch (res.getStatus()) {
                        case "SUCCESS"  -> success.incrementAndGet();
                        case "REJECTED" -> rejected.incrementAndGet();
                        default         -> failed.incrementAndGet();
                    }
                } catch (Exception e) {
                    failed.incrementAndGet();   // never let one task kill the run
                }
            }));
        }
        for (Future<?> f : futures) f.get();
        executor.shutdown();
        executor.awaitTermination(600, TimeUnit.SECONDS);
        double seconds = (System.nanoTime() - start) / 1e9;

        // ---- balance validation ----
        boolean balanced = validateBalances(requests);

        // ---- pool snapshot (real HikariCP metric) ----
        int activeConn = -1, maxConn = -1;
        if (dataSource instanceof HikariDataSource h) {
            activeConn = h.getHikariPoolMXBean().getActiveConnections();
            maxConn    = h.getMaximumPoolSize();
        }

        double avgMs = requests.isEmpty() ? 0 : (totalNanos.sum() / (double) requests.size()) / 1e6;
        double tps   = TOTAL_TXNS / seconds;   // TPS = submitted / elapsed (same formula all runs)

        System.out.printf("%-8s %9d %9d %8d %9d %10.2f %10.2f %9.2f %7s | pool %d/%d%n",
                workers, TOTAL_TXNS, success.get(), failed.get(), rejected.get(),
                seconds, tps, avgMs, balanced, activeConn, maxConn);
    }

    private TransactionResponse dispatch(TransactionRequest req) {
        return switch (req.getType()) {
            case "DEPOSIT"    -> transactionService.deposit(req);
            case "WITHDRAWAL" -> transactionService.withdraw(req);
            case "TRANSFER"   -> transactionService.transfer(req);
            default -> throw new IllegalArgumentException("bad type " + req.getType());
        };
    }

    /** Expected per-account balances computed from the workload, compared with real DB values. */
    private boolean validateBalances(List<TransactionRequest> requests) {
        // exact per-account deltas: deposit credits dest, withdrawal debits src,
        // transfer debits src + credits dest — computed from the actual request list
        Map<String, BigDecimal> expected = new HashMap<>();
        for (String num : pool) expected.put(num, baselineBalances.get(num));
        int deposits = 0, withdrawals = 0, transfers = 0;
        for (TransactionRequest r : requests) {
            switch (r.getType()) {
                case "DEPOSIT"    -> { add(expected, r.getDestinationAccount(), r.getAmount()); deposits++; }
                case "WITHDRAWAL" -> { add(expected, r.getSourceAccount(), r.getAmount().negate()); withdrawals++; }
                case "TRANSFER"   -> { add(expected, r.getSourceAccount(), r.getAmount().negate());
                                       add(expected, r.getDestinationAccount(), r.getAmount()); transfers++; }
            }
        }

        BigDecimal actualTotal = BigDecimal.ZERO, expectedTotal = BigDecimal.ZERO;
        boolean nonNeg = true, ok = true;
        for (String num : pool) {
            Account a = accountRepository.findByAccountNumber(num).orElseThrow();
            BigDecimal exp = expected.get(num);
            if (a.getBalance().compareTo(exp) != 0) ok = false;
            if (a.getBalance().signum() < 0) nonNeg = false;
            actualTotal = actualTotal.add(a.getBalance());
            expectedTotal = expectedTotal.add(exp);
            baselineBalances.put(num, a.getBalance());   // next run starts from here
        }
        // pool-wide conservation: transfers net zero, deposits add, withdrawals subtract
        ok = ok && nonNeg && actualTotal.compareTo(expectedTotal) == 0;

        System.out.printf("   pool balances -> actual=%s expected=%s nonNegative=%s (d=%d w=%d t=%d)%n",
                actualTotal, expectedTotal, nonNeg, deposits, withdrawals, transfers);
        return ok;
    }

    private void add(Map<String, BigDecimal> map, String acc, BigDecimal delta) {
        map.put(acc, map.get(acc).add(delta));
    }

    // ---------------- tests: one per worker count ----------------

    private void printHeader() {
        System.out.println("\nThreads  TotalTxns   Success   Failed  Rejected    TimeSec        TPS    AvgMs Balanced | pool");
        System.out.println("-------  ---------  --------  ------  --------  ----------  ---------  ------  --------  ----");
    }

    @Test void benchmark_1_worker()  throws Exception { printHeader(); runBenchmark(1); }
    @Test void benchmark_5_workers() throws Exception { printHeader(); runBenchmark(5); }
    @Test void benchmark_10_workers() throws Exception { printHeader(); runBenchmark(10); }
    @Test void benchmark_20_workers() throws Exception { printHeader(); runBenchmark(20); }

}

