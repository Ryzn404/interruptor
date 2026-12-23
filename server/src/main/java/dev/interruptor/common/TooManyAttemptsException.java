package dev.interruptor.common;

import java.time.Duration;

/** Senhas erradas demais em pouco tempo: vira 429, com a espera também no {@code Retry-After}. */
public class TooManyAttemptsException extends RuntimeException {

    private final Duration retryAfter;

    public TooManyAttemptsException(Duration retryAfter) {
        super("Muitas tentativas com a senha errada. Tente de novo em " + minutes(retryAfter) + ".");
        this.retryAfter = retryAfter;
    }

    public Duration retryAfter() {
        return retryAfter;
    }

    private static String minutes(Duration wait) {
        long minutes = Math.ceilDiv(wait.toMillis(), 60_000);
        return minutes == 1 ? "1 minuto" : minutes + " minutos";
    }
}
