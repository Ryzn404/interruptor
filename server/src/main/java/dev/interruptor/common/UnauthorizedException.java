package dev.interruptor.common;

/** Credencial que deixou de valer no meio da requisição: vira 401 com a mensagem como {@code detail}. */
public class UnauthorizedException extends RuntimeException {

    public UnauthorizedException(String message) {
        super(message);
    }
}
