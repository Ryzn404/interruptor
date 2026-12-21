package dev.interruptor.evaluation;

import java.nio.charset.StandardCharsets;

/**
 * MurmurHash3 x86 de 32 bits sobre os bytes UTF-8 do texto, igual ao {@code murmur3_32} do SDK.
 * Os vetores publicados do algoritmo estão em {@code conformance/cases.json}.
 */
public final class Murmur3 {

    private static final int C1 = 0xcc9e2d51;
    private static final int C2 = 0x1b873593;

    private Murmur3() {}

    /** Hash como inteiro sem sinal (0 a 2^32 - 1). */
    public static long hash32(String input, int seed) {
        byte[] data = utf8(input);
        int length = data.length;
        int blocks = length >>> 2;
        int h = seed;

        for (int i = 0; i < blocks; i++) {
            int o = i << 2;
            int k = (data[o] & 0xff)
                    | (data[o + 1] & 0xff) << 8
                    | (data[o + 2] & 0xff) << 16
                    | (data[o + 3] & 0xff) << 24;
            h ^= scramble(k);
            h = Integer.rotateLeft(h, 13);
            h = h * 5 + 0xe6546b64;
        }

        int tail = blocks << 2;
        int remaining = length & 3;
        if (remaining > 0) {
            int k = 0;
            if (remaining == 3) k ^= (data[tail + 2] & 0xff) << 16;
            if (remaining >= 2) k ^= (data[tail + 1] & 0xff) << 8;
            k ^= data[tail] & 0xff;
            h ^= scramble(k);
        }

        h ^= length;
        h ^= h >>> 16;
        h *= 0x85ebca6b;
        h ^= h >>> 13;
        h *= 0xc2b2ae35;
        h ^= h >>> 16;
        return Integer.toUnsignedLong(h);
    }

    /** Grupo de 0 a 99 do usuário nesta flag: {@code hash32(flagKey + ":" + userKey, 0) % 100}. */
    public static int bucket(String flagKey, String userKey) {
        return (int) (hash32(flagKey + ":" + userKey, 0) % 100);
    }

    /**
     * UTF-8 como no {@code TextEncoder} do JavaScript: surrogate sem par (um emoji cortado ao meio)
     * vira U+FFFD. O {@code getBytes} sozinho trocaria por "?", e o usuário cairia em outro grupo.
     */
    private static byte[] utf8(String input) {
        int[] codePoints = input.codePoints().map(c -> c >= 0xD800 && c <= 0xDFFF ? 0xFFFD : c).toArray();
        return new String(codePoints, 0, codePoints.length).getBytes(StandardCharsets.UTF_8);
    }

    private static int scramble(int k) {
        k *= C1;
        k = Integer.rotateLeft(k, 15);
        return k * C2;
    }
}
