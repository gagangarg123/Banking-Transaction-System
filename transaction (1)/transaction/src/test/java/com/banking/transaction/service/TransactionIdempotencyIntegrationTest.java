package com.banking.transaction.service;

import com.banking.transaction.dto.TransactionRequest;
import com.banking.transaction.models.Account;
import com.banking.transaction.models.Customer;
import com.banking.transaction.repository.AccountRepository;
import com.banking.transaction.repository.CustomerRepository;
import com.banking.transaction.repository.TransactionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class TransactionIdempotencyIntegrationTest {

    @Autowired TransactionService transactionService;
    @Autowired AccountRepository accountRepository;
    @Autowired CustomerRepository customerRepository;
    @Autowired TransactionRepository transactionRepository;

    private String accA, accB;

    @BeforeEach
    void setup() {
        String u = String.valueOf(System.currentTimeMillis());
        Customer c = new Customer("IdemTest", "idem-" + u + "@t.com", "0");
        c.setPassword("test123");
        customerRepository.save(c);

        accA = "IDMA-" + u;
        accB = "IDMB-" + u;
        save(accA, c, new BigDecimal("1000"));
        save(accB, c, BigDecimal.ZERO);
    }

    private void save(String num, Customer c, BigDecimal bal) {
        Account a = new Account();
        a.setAccountNumber(num);
        a.setCustomer(c);
        a.setBalance(bal);
        a.setStatus(Account.AccountStatus.ACTIVE);
        a.setAccountType(Account.AccountType.SAVINGS);
        a.setDailyWithdrawalLimit(new BigDecimal("999999"));
        a.setDailyTransferLimit(new BigDecimal("999999"));
        accountRepository.save(a);
    }

    private TransactionRequest req(String txnId, String type, String src, String dst, String amount) {
        TransactionRequest r = new TransactionRequest();
        r.setTransactionId(txnId);
        r.setType(type);
        r.setAmount(new BigDecimal(amount));
        r.setSourceAccount(src);
        r.setDestinationAccount(dst);
        return r;
    }

    private BigDecimal bal(String acc) {
        return accountRepository.findByAccountNumber(acc).orElseThrow().getBalance();
    }

    @Test
    void deposit_sameTxnIdTwice_appliedOnce() {
        String txnId = "IDEM-D-" + System.nanoTime();

        var r1 = transactionService.deposit(req(txnId, "DEPOSIT", null, accB, "500"));
        var r2 = transactionService.deposit(req(txnId, "DEPOSIT", null, accB, "500"));

        assertEquals("SUCCESS", r1.getStatus());
        assertEquals("FAILED", r2.getStatus(), "Duplicate txnId must be rejected");
        assertTrue(r2.getMessage().toLowerCase().contains("duplicate")
                || r2.getStatus().equals("FAILED"));
        assertEquals(0, new BigDecimal("500").compareTo(bal(accB)),
                "Balance must be 500 — applied ONCE, not twice");
        assertEquals(1, transactionRepository.findAll().stream()
                .filter(t -> txnId.equals(t.getTransactionId())).count(),
                "Exactly one transaction row must exist");
    }

    @Test
    void withdrawal_sameTxnIdTwice_appliedOnce() {
        String txnId = "IDEM-W-" + System.nanoTime();

        var r1 = transactionService.withdraw(req(txnId, "WITHDRAWAL", accA, null, "300"));
        var r2 = transactionService.withdraw(req(txnId, "WITHDRAWAL", accA, null, "300"));

        assertEquals("SUCCESS", r1.getStatus());
        assertEquals("FAILED", r2.getStatus(), "Duplicate txnId must be rejected");
        assertEquals(0, new BigDecimal("700").compareTo(bal(accA)),
                "Balance must be 700 — debited ONCE, not twice");
    }

    @Test
    void transfer_sameTxnIdTwice_appliedOnce() {
        String txnId = "IDEM-T-" + System.nanoTime();

        var r1 = transactionService.transfer(req(txnId, "TRANSFER", accA, accB, "400"));
        var r2 = transactionService.transfer(req(txnId, "TRANSFER", accA, accB, "400"));

        assertEquals("SUCCESS", r1.getStatus());
        assertEquals("FAILED", r2.getStatus(), "Duplicate txnId must be rejected");
        assertEquals(0, new BigDecimal("600").compareTo(bal(accA)),
                "Source must be 600 — debited ONCE");
        assertEquals(0, new BigDecimal("400").compareTo(bal(accB)),
                "Dest must be 400 — credited ONCE");
    }

    @Test
    void differentTxnIds_bothApply() {
        // Sanity: different IDs are NOT duplicates — both should succeed
        var r1 = transactionService.deposit(req("IDEM-X1-" + System.nanoTime(), "DEPOSIT", null, accB, "100"));
        var r2 = transactionService.deposit(req("IDEM-X2-" + System.nanoTime(), "DEPOSIT", null, accB, "100"));

        assertEquals("SUCCESS", r1.getStatus());
        assertEquals("SUCCESS", r2.getStatus());
        assertEquals(0, new BigDecimal("200").compareTo(bal(accB)));
    }
}
