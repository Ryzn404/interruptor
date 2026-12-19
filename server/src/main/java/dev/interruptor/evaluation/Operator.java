package dev.interruptor.evaluation;

import java.util.Arrays;
import java.util.Optional;

/** Operadores das regras, com o nome usado no JSON. */
public enum Operator {
    EQUALS("equals"),
    IN("in"),
    CONTAINS("contains"),
    GREATER_THAN("greaterThan"),
    LESS_THAN("lessThan");

    private final String json;

    Operator(String json) {
        this.json = json;
    }

    public String json() {
        return json;
    }

    public static Optional<Operator> fromJson(String name) {
        return Arrays.stream(values()).filter(op -> op.json.equals(name)).findFirst();
    }
}
