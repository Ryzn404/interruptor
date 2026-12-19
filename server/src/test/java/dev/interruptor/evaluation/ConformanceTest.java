package dev.interruptor.evaluation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.DynamicTest.dynamicTest;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.databind.json.JsonMapper;

/**
 * Executa {@code conformance/cases.json}, o mesmo arquivo que o SDK TypeScript executa.
 * Se Java e TypeScript discordarem em qualquer caso, o build quebra.
 */
class ConformanceTest {

    @JsonIgnoreProperties(ignoreUnknown = true)
    record ConformanceFile(Hash hash, List<Case> cases) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Hash(List<Vector> vectors, List<Bucket> buckets) {}

    record Vector(String input, long seed, long expected, String hex) {}

    record Bucket(String flagKey, String userKey, int expected) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Case(String name, FlagDefinition flag, Map<String, Object> context, Boolean fallback, EvaluationResult expected) {}

    private static final ConformanceFile FILE = load();

    private static ConformanceFile load() {
        try {
            String json = Files.readString(Path.of("..", "conformance", "cases.json"));
            return JsonMapper.builder().build().readValue(json, ConformanceFile.class);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Test
    void theFileHasCases() {
        assertThat(FILE.cases()).hasSizeGreaterThan(30);
        assertThat(FILE.hash().vectors()).isNotEmpty();
        assertThat(FILE.hash().buckets()).isNotEmpty();
    }

    @TestFactory
    Stream<DynamicTest> publishedMurmur3Vectors() {
        return FILE.hash().vectors().stream().map(v -> dynamicTest(
                "hash de \"" + v.input() + "\" (seed " + v.seed() + ") = 0x" + v.hex(),
                () -> assertThat(Murmur3.hash32(v.input(), (int) v.seed())).isEqualTo(v.expected())));
    }

    @TestFactory
    Stream<DynamicTest> rolloutBuckets() {
        return FILE.hash().buckets().stream().map(b -> dynamicTest(
                b.flagKey() + ":" + b.userKey() + " cai no bucket " + b.expected(),
                () -> assertThat(Murmur3.bucket(b.flagKey(), b.userKey())).isEqualTo(b.expected())));
    }

    @TestFactory
    Stream<DynamicTest> evaluationCases() {
        return FILE.cases().stream().map(c -> dynamicTest(c.name(), () -> assertThat(
                        Evaluator.evaluate(c.flag(), c.context(), Boolean.TRUE.equals(c.fallback())))
                .isEqualTo(c.expected())));
    }
}
