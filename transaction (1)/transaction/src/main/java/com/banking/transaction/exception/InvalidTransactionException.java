package com.banking.transaction.exception;

import org.springframework.http.HttpStatus;

public class InvalidTransactionException extends ApiException {
    public InvalidTransactionException(String reason) {
        super(HttpStatus.BAD_REQUEST, reason);
    }
}
