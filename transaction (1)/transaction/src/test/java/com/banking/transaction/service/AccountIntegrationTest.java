package com.banking.transaction.service;

import com.banking.transaction.dto.AccountRequest;
import com.banking.transaction.dto.CustomerRequest;
import com.banking.transaction.repository.AccountRepository;
import com.banking.transaction.repository.CustomerRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

// Real-DB integration test for account creation flow:
// customer -> account -> verify persisted, freeze/unfreeze, multi-account.
@SpringBootTest
class AccountIntegrationTest {

    @Autowired CustomerService customerService;
    @Autowired AccountService accountService;
    @Autowired CustomerRepository customerRepository;
    @Autowired AccountRepository accountRepository;

    private Long newCustomer() {
        CustomerRequest r = new CustomerRequest();
        r.setName("AccTest " + System.nanoTime());
        r.setEmail("acct-" + System.nanoTime() + "@t.com");
        r.setPhone("9" + String.valueOf(System.nanoTime()).substring(0, 9));
        r.setPassword("test12345");
        return customerService.createCustomer(r).getId();
    }

    private AccountRequest req(String accNo, Long custId, String type, String bal) {
        AccountRequest r = new AccountRequest();
        r.setAccountNumber(accNo);
        r.setCustomerId(custId);
        r.setAccountType(type);
        r.setBalance(new BigDecimal(bal));
        return r;
    }

    private String accNo() {
        return "IT" + System.currentTimeMillis() + String.format("%03d", (int) (Math.random() * 1000));
    }

    @Test
    void createAccount_persistsToDb() {
        Long custId = newCustomer();
        String no = accNo();

        var res = accountService.createAccount(req(no, custId, "SAVINGS", "2500"));

        assertEquals(no, res.getAccountNumber());
        assertEquals(custId, res.getCustomerId());
        assertEquals(0, new BigDecimal("2500").compareTo(res.getBalance()));
        // verify actually in DB
        var db = accountRepository.findByAccountNumber(no);
        assertTrue(db.isPresent());
        assertEquals("ACTIVE", db.get().getStatus().name());
    }

    @Test
    void createAccount_duplicateNumber_conflict() {
        Long custId = newCustomer();
        String no = accNo();
        accountService.createAccount(req(no, custId, "SAVINGS", "0"));

        var ex = assertThrows(ResponseStatusException.class,
                () -> accountService.createAccount(req(no, custId, "CURRENT", "0")));
        assertEquals(409, ex.getStatusCode().value());
    }

    @Test
    void createAccount_unknownCustomer_fails() {
        var ex = assertThrows(ResponseStatusException.class,
                () -> accountService.createAccount(req(accNo(), 999999L, "SAVINGS", "0")));
        assertEquals(404, ex.getStatusCode().value());
    }

    @Test
    void createAccount_negativeBalance_rejected() {
        Long custId = newCustomer();
        var ex = assertThrows(ResponseStatusException.class,
                () -> accountService.createAccount(req(accNo(), custId, "SAVINGS", "-100")));
        assertEquals(400, ex.getStatusCode().value());
    }

    @Test
    void multipleAccounts_sameCustomer_allPersist() {
        Long custId = newCustomer();
        String n1 = accNo(), n2 = accNo(), n3 = accNo();

        accountService.createAccount(req(n1, custId, "SAVINGS", "100"));
        accountService.createAccount(req(n2, custId, "CURRENT", "200"));
        accountService.createAccount(req(n3, custId, "SAVINGS", "300"));

        var mine = accountRepository.findAll().stream()
                .filter(a -> a.getCustomer().getId().equals(custId)).toList();
        assertEquals(3, mine.size(), "Customer should have 3 accounts");
    }

    @Test
    void freezeUnfreeze_persistsStatus() {
        Long custId = newCustomer();
        String no = accNo();
        accountService.createAccount(req(no, custId, "SAVINGS", "0"));

        var frozen = accountService.freezeAccount(no);
        assertEquals("FROZEN", frozen.getStatus());
        assertEquals("FROZEN", accountRepository.findByAccountNumber(no).get().getStatus().name());

        var active = accountService.unfreezeAccount(no);
        assertEquals("ACTIVE", active.getStatus());
    }

    @Test
    void getAccountByNumber_returnsDetails() {
        Long custId = newCustomer();
        String no = accNo();
        accountService.createAccount(req(no, custId, "SAVINGS", "777"));

        var res = accountService.getAccountByNumber(no);
        assertEquals(no, res.getAccountNumber());
        assertEquals(0, new BigDecimal("777").compareTo(res.getBalance()));
    }
}
