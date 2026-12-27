package dev.interruptor.common;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

/** A hora com a precisão do banco, que guarda microssegundos: quem grava recebe a mesma data de quem lê depois. */
public final class Timestamps {

    private Timestamps() {}

    public static Instant now() {
        return Instant.now().truncatedTo(ChronoUnit.MICROS);
    }
}
