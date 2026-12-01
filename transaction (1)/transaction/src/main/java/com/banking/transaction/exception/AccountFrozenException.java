package com.banking.transaction.exception;

import org.springframework.http.HttpStatus;

public class AccountFrozenException extends ApiException {
    public AccountFrozenException(String accountNumber) {
        super(HttpStatus.CONFLICT, "Account is frozen or inactive: " + accountNumber);
    }
}
