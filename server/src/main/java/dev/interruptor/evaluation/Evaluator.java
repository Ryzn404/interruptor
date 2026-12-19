package dev.interruptor.evaluation;

import java.util.List;
import java.util.Map;
import java.util.OptionalDouble;
import java.util.regex.Pattern;

/**
 * Avaliação de flags, na mesma ordem do SDK TypeScript:
 * inexistente → fallback; desligada → false; regra falha → valor padrão;
 * dentro do rollout → true; senão → false.
 */
public final class Evaluator {

    /** Formato numérico aceito nas regras e em textos do contexto: sem espaços, sem expoente. */
    private static final Pattern NUMERIC = Pattern.compile("-?\\d+(\\.\\d+)?");

    private Evaluator() {}

    public static EvaluationResult evaluate(FlagDefinition flag, Map<String, ?> context, boolean fallback) {
        if (flag == null) return new EvaluationResult(fallback, Reason.FLAG_NOT_FOUND);
        if (!flag.enabled()) return new EvaluationResult(false, Reason.DISABLED);
        Map<String, ?> ctx = context == null ? Map.of() : context;
        List<Rule> rules = flag.rules() == null ? List.of() : flag.rules();
        if (!rules.stream().allMatch(rule -> matches(rule, ctx))) {
            return new EvaluationResult(flag.defaultValue(), Reason.TARGETING_MISS);
        }
        return isInRollout(flag.key(), ctx.get("userKey"), flag.rolloutPercentage())
                ? new EvaluationResult(true, Reason.IN_ROLLOUT)
                : new EvaluationResult(false, Reason.OUT_OF_ROLLOUT);
    }

    /** Atributo ausente, {@code null} ou operador desconhecido nunca batem. */
    public static boolean matches(Rule rule, Map<String, ?> context) {
        Object actual = context.get(rule.attribute());
        if (actual == null) return false;
        List<String> values = rule.values() == null ? List.of() : rule.values();
        return Operator.fromJson(rule.operator())
                .map(operator -> switch (operator) {
                    case EQUALS -> !values.isEmpty() && same(actual, values.getFirst());
                    case IN -> values.stream().anyMatch(value -> same(actual, value));
                    case CONTAINS -> actual instanceof String text && values.stream().anyMatch(text::contains);
                    case GREATER_THAN, LESS_THAN -> compare(operator, actual, values);
                })
                .orElse(false);
    }

    public static boolean isInRollout(String flagKey, Object userKey, int percentage) {
        if (percentage >= 100) return true;
        if (percentage <= 0) return false;
        if (!(userKey instanceof String key) || key.isEmpty()) return false;
        return Murmur3.bucket(flagKey, key) < percentage;
    }

    private static boolean compare(Operator operator, Object actual, List<String> values) {
        OptionalDouble left = toNumber(actual);
        OptionalDouble right = values.isEmpty() ? OptionalDouble.empty() : toNumber(values.getFirst());
        if (left.isEmpty() || right.isEmpty()) return false;
        return operator == Operator.GREATER_THAN
                ? left.getAsDouble() > right.getAsDouble()
                : left.getAsDouble() < right.getAsDouble();
    }

    private static boolean same(Object actual, String expected) {
        if (actual instanceof String text) return text.equals(expected);
        if (actual instanceof Boolean bool) return expected.equals(bool.toString());
        if (actual instanceof Number number) {
            return NUMERIC.matcher(expected).matches() && Double.parseDouble(expected) == number.doubleValue();
        }
        return false;
    }

    private static OptionalDouble toNumber(Object value) {
        if (value instanceof Number number) {
            double d = number.doubleValue();
            return Double.isFinite(d) ? OptionalDouble.of(d) : OptionalDouble.empty();
        }
        if (value instanceof String text && NUMERIC.matcher(text).matches()) {
            return OptionalDouble.of(Double.parseDouble(text));
        }
        return OptionalDouble.empty();
    }
}
