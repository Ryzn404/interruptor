package dev.interruptor.evaluation;

/** Por que a avaliação deu o resultado que deu. */
public enum Reason {
    FLAG_NOT_FOUND,
    DISABLED,
    TARGETING_MISS,
    IN_ROLLOUT,
    OUT_OF_ROLLOUT
}
