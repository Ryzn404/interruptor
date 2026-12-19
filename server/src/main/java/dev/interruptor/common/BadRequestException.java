package dev.interruptor.common;

/** Pedido inválido segundo as regras de negócio: vira 400. */
public class BadRequestException extends RuntimeException {
    public BadRequestException(String message) {
        super(message);
    }
}
