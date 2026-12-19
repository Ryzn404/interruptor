package dev.interruptor.common;

/** Recurso inexistente: vira 404 com a mensagem como {@code detail}. */
public class NotFoundException extends RuntimeException {
    public NotFoundException(String message) {
        super(message);
    }
}
