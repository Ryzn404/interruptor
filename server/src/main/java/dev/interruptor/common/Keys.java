package dev.interruptor.common;

/** Formato das chaves de projeto, ambiente e flag (usadas em URLs e no SDK). */
public final class Keys {

    /** Quantificadores possessivos: sem voltar atrás, uma chave gigante não estoura a pilha da regex. */
    public static final String PATTERN = "[a-z0-9]++(-[a-z0-9]++)*+";
    public static final String MESSAGE = "use letras minúsculas, números e hífens (ex.: novo-checkout)";

    private Keys() {}
}
