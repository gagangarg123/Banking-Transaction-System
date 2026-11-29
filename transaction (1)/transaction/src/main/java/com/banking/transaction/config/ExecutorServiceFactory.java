package com.banking.transaction.config;

import org.springframework.stereotype.Component;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@Component
public class ExecutorServiceFactory {

    private static final int QUEUE_CAPACITY = 1000;

    // Bounded executor: fixed worker threads + bounded queue + caller-runs backpressure.
    // If the queue fills up, the submitting thread runs the task itself —
    // this prevents unbounded memory growth under heavy load.
    public ExecutorService createExecutor(int workers) {
        return new ThreadPoolExecutor(
                workers,
                workers,
                0L,
                TimeUnit.MILLISECONDS,
                new LinkedBlockingQueue<>(QUEUE_CAPACITY),
                new ThreadPoolExecutor.CallerRunsPolicy());
    }
}
