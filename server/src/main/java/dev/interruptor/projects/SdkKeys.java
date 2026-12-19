package dev.interruptor.projects;

import java.security.SecureRandom;
import java.util.Base64;

/** Chaves de SDK: {@code int-<ambiente>-<32 caracteres aleatórios>}, com 192 bits de entropia. */
final class SdkKeys {

    private static final SecureRandom RANDOM = new SecureRandom();

    private SdkKeys() {}

    static String generate(String environmentKey) {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return "int-" + environmentKey + "-" + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    /** Só o fim da chave, para a auditoria não guardar segredos. */
    static String masked(String sdkKey) {
        return "…" + sdkKey.substring(Math.max(0, sdkKey.length() - 4));
    }
}
