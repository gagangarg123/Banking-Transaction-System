package com.banking.transaction.exception;

import org.springframework.http.HttpStatus;

public class InsufficientBalanceException extends ApiException {
    public InsufficientBalanceException(String accountNumber, String required) {
        super(HttpStatus.CONFLICT, "Insufficient balance in " + accountNumber + ": need " + required);
    }
}
