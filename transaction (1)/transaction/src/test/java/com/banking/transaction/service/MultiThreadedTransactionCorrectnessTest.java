package com.banking.transaction.service;

import com.banking.transaction.config.ExecutorServiceFactory;
import com.banking.transaction.dto.TransactionRequest;
import com.banking.transaction.dto.TransactionResponse;
import com.banking.transaction.models.Account;
import com.banking.transaction.models.Customer;
import com.banking.transaction.repository.AccountRepository;
import com.banking.transaction.repository.CustomerRepository;
import com.banking.transaction.util.TransactionWorkloadGenerator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.math.BigDecimal;
import java.util.List;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class MultiThreadedTransactionCorrectnessTest {

    @Autowired
    private TransactionService transactionService;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private ExecutorServiceFactory executorFactory;

    private String testAccountNumber;

    @BeforeEach
    void setup() {
        String unique = String.valueOf(System.currentTimeMillis());
        Customer c = new Customer("ConcurrencyTest", "conc-" + unique + "@test.com", "000");
        c.setPassword("test123");
        customerRepository.save(c);

        Account acc = new Account();
        acc.setAccountNumber("CONC-" + unique);
        acc.setCustomer(c);
        acc.setBalance(new BigDecimal("10000"));
        acc.setStatus(Account.AccountStatus.ACTIVE);
        acc.setAccountType(Account.AccountType.SAVINGS);
        acc.setDailyWithdrawalLimit(new BigDecimal("100000"));
        acc.setDailyTransferLimit(new BigDecimal("100000"));
        accountRepository.save(acc);
        testAccountNumber = "CONC-" + unique;
    }

    @Test
    void concurrentWithdrawals_onlyOneSucceeds() throws Exception {
        // ₹10,000 balance — two concurrent withdrawals of ₹6,000 and ₹7,000
        // (combined ₹13,000 > ₹10,000) — exactly ONE must succeed.
        ExecutorService executor = executorFactory.createExecutor(2);
        CountDownLatch start = new CountDownLatch(1);
        AtomicInteger success = new AtomicInteger();
        AtomicInteger failed = new AtomicInteger();

        TransactionRequest w6000 = TransactionWorkloadGenerator
                .withdrawals(testAccountNumber, 1, new BigDecimal("6000")).get(0);
        TransactionRequest w7000 = TransactionWorkloadGenerator
                .withdrawals(testAccountNumber, 1, new BigDecimal("7000")).get(0);

        Future<?> f1 = executor.submit(() -> {
            await(start);
            TransactionResponse res = transactionService.withdraw(w6000);
            if ("SUCCESS".equals(res.getStatus())) success.incrementAndGet();
            else failed.incrementAndGet();
        });
        Future<?> f2 = executor.submit(() -> {
            await(start);
            TransactionResponse res = transactionService.withdraw(w7000);
            if ("SUCCESS".equals(res.getStatus())) success.incrementAndGet();
            else failed.incrementAndGet();
        });

        start.countDown();   // release both threads simultaneously
        f1.get(); f2.get();
        executor.shutdown();

        Account after = accountRepository.findByAccountNumber(testAccountNumber).orElseThrow();

        System.out.println("========== CONCURRENCY RESULT ==========");
        System.out.println("Initial balance : 10000");
        System.out.println("Withdrawal 1    : 6000");
        System.out.println("Withdrawal 2    : 7000");
        System.out.println("Success         : " + success.get());
        System.out.println("Failed          : " + failed.get());
        System.out.println("Final balance   : " + after.getBalance());
        System.out.println("========================================");

        // FOR UPDATE lock serializes the two withdrawals — only one fits.
        assertEquals(1, success.get(), "Exactly one withdrawal must succeed");
        assertEquals(1, failed.get(), "Exactly one withdrawal must fail (insufficient)");
        BigDecimal bal = after.getBalance();
        assertTrue(bal.compareTo(new BigDecimal("4000")) == 0
                || bal.compareTo(new BigDecimal("3000")) == 0,
                "Balance must be 4000 (6000 won) or 3000 (7000 won), got " + bal);
        assertTrue(bal.signum() >= 0, "Balance must never be negative");
    }

    private void await(CountDownLatch latch) {
        try { latch.await(10, TimeUnit.SECONDS); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }
}
