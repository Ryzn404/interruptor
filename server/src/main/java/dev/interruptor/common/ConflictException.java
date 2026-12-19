package dev.interruptor.common;

/** Conflito com o estado atual (chave repetida, por exemplo): vira 409. */
public class ConflictException extends RuntimeException {
    public ConflictException(String message) {
        super(message);
    }
}
