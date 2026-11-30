package com.banking.transaction.service;

import com.banking.transaction.dto.TransactionRequest;
import com.banking.transaction.dto.TransactionResponse;
import com.banking.transaction.models.Account;
import com.banking.transaction.models.Customer;
import com.banking.transaction.repository.AccountRepository;
import com.banking.transaction.repository.CustomerRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class TransactionRetrievalIntegrationTest {

    @Autowired TransactionService transactionService;
    @Autowired AccountRepository accountRepository;
    @Autowired CustomerRepository customerRepository;

    private String accA, accB, otherAcc;
    private static final BigDecimal INIT = new BigDecimal("10000");

    @BeforeEach
    void setup() {
        String u = String.valueOf(System.currentTimeMillis());
        Customer c = new Customer("RetrievalTest", "rt-" + u + "@t.com", "0");
        c.setPassword("test123");
        customerRepository.save(c);
        accA = "RTA-" + u;
        accB = "RTB-" + u;
        otherAcc = "RTO-" + u;
        save(accA, c, INIT);
        save(accB, c, BigDecimal.ZERO);
        save(otherAcc, c, INIT);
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

    private TransactionRequest req(String id, String type, String src, String dst, String amt) {
        TransactionRequest r = new TransactionRequest();
        r.setTransactionId(id);
        r.setType(type);
        r.setAmount(new BigDecimal(amt));
        r.setSourceAccount(src);
        r.setDestinationAccount(dst);
        return r;
    }

    @Test
    void accountTransactions_returnsBothSidesNewestFirst() {
        // deposit into accA, then transfer accA -> accB
        transactionService.deposit(req("RT-D1-" + System.nanoTime(), "DEPOSIT", null, accA, "500"));
        transactionService.transfer(req("RT-T1-" + System.nanoTime(), "TRANSFER", accA, accB, "200"));

        List<TransactionResponse> txs = transactionService.getByAccount(accA);

        // accA appears as destination in deposit AND source in transfer → 2 rows
        assertEquals(2, txs.size(), "accA should see deposit + transfer");
        // newest first: transfer was created after deposit
        assertTrue(txs.get(0).getTransactionId().startsWith("RT-T1"),
                "Newest transaction (transfer) must come first");
        assertTrue(txs.get(1).getTransactionId().startsWith("RT-D1"));
    }

    @Test
    void accountTransactions_excludesUnrelatedAccounts() {
        transactionService.deposit(req("RT-D2-" + System.nanoTime(), "DEPOSIT", null, accA, "100"));
        transactionService.deposit(req("RT-D3-" + System.nanoTime(), "DEPOSIT", null, otherAcc, "999"));

        List<TransactionResponse> mine = transactionService.getByAccount(accA);
        assertTrue(mine.stream().allMatch(t ->
                accA.equals(t.getDestinationAccount()) || accA.equals(t.getSourceAccount())),
                "Only transactions touching accA must be returned");
        assertFalse(mine.stream().anyMatch(t ->
                otherAcc.equals(t.getSourceAccount()) || otherAcc.equals(t.getDestinationAccount())),
                "otherAcc transactions must not leak into accA history");
    }

    @Test
    void getAllTransactions_containsCreatedOnes() {
        String id = "RT-D4-" + System.nanoTime();
        transactionService.deposit(req(id, "DEPOSIT", null, accA, "50"));

        List<TransactionResponse> all = transactionService.getAllTransactions();
        assertTrue(all.stream().anyMatch(t -> t.getTransactionId().equals(id)),
                "getAllTransactions must include the newly created deposit");
    }

    @Test
    void accountWithNoTransactions_returnsEmpty() {
        List<TransactionResponse> empty = transactionService.getByAccount(accB);
        assertTrue(empty.isEmpty(), "Fresh account with no transactions → empty list");
    }
}
