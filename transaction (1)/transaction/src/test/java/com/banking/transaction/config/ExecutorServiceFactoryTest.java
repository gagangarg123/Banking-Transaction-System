package com.banking.transaction.config;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

class ExecutorServiceFactoryTest {

    private final ExecutorServiceFactory factory = new ExecutorServiceFactory();

    @Test
    void executesAllSubmittedTasks() throws Exception {
        ExecutorService executor = factory.createExecutor(4);
        try {
            List<Callable<Integer>> tasks = IntStream.range(0, 20)
                    .mapToObj(i -> (Callable<Integer>) () -> i * i)
                    .collect(Collectors.toList());

            List<Future<Integer>> futures = tasks.stream()
                    .map(executor::submit)
                    .collect(Collectors.toList());

            for (int i = 0; i < futures.size(); i++) {
                assertEquals(i * i, futures.get(i).get(5, TimeUnit.SECONDS));
            }
        } finally {
            executor.shutdown();
            assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS));
        }
    }

    @Test
    void neverExceedsWorkerCount() throws Exception {
        int workers = 3;
        ExecutorService executor = factory.createExecutor(workers);
        try {
            AtomicInteger concurrent = new AtomicInteger();
            AtomicInteger maxSeen = new AtomicInteger();
            int tasks = 30;

            List<Future<?>> futures = IntStream.range(0, tasks)
                    .mapToObj(i -> executor.submit(() -> {
                        int now = concurrent.incrementAndGet();
                        maxSeen.accumulateAndGet(now, Math::max);
                        Thread.sleep(20);
                        concurrent.decrementAndGet();
                        return null;
                    }))
                    .collect(Collectors.toList());

            for (Future<?> f : futures) f.get(10, TimeUnit.SECONDS);

            // bounded pool: at most `workers` tasks run simultaneously
            assertTrue(maxSeen.get() <= workers,
                    "Expected <= " + workers + " concurrent, saw " + maxSeen.get());
            assertTrue(maxSeen.get() > 1, "Tasks should actually run in parallel");
        } finally {
            executor.shutdown();
            assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS));
        }
    }

    @Test
    void callerRunsPolicyPreventsTaskLossWhenQueueFull() throws Exception {
        // 1 worker + queue 1000: submit >1001 quick tasks from caller thread.
        // Once queue is full, CallerRunsPolicy makes the SUBMITTING thread
        // execute the task itself — every task must still complete.
        ExecutorService executor = factory.createExecutor(1);
        AtomicInteger done = new AtomicInteger();
        try {
            int total = 1500; // > queue capacity (1000) + 1 worker
            List<Future<?>> futures = IntStream.range(0, total)
                    .mapToObj(i -> executor.submit(() -> {
                        done.incrementAndGet();
                        return null;
                    }))
                    .collect(Collectors.toList());

            for (Future<?> f : futures) f.get(30, TimeUnit.SECONDS);

            assertEquals(total, done.get(), "CallerRunsPolicy must not drop tasks");
        } finally {
            executor.shutdown();
            assertTrue(executor.awaitTermination(30, TimeUnit.SECONDS));
        }
    }

    @Test
    void shutdownReleasesThreads() throws Exception {
        ExecutorService executor = factory.createExecutor(2);
        executor.shutdown();
        assertTrue(executor.awaitTermination(5, TimeUnit.SECONDS));
        assertTrue(executor.isTerminated());
    }
}
