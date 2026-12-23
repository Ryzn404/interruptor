package dev.interruptor.flags;

import dev.interruptor.common.BadRequestException;
import dev.interruptor.evaluation.Operator;
import dev.interruptor.evaluation.Rule;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Pattern;

/** Regras inválidas viram 400 com uma mensagem que diz qual regra corrigir e como. */
final class RuleValidator {

    static final int MAX_RULES = 20;
    static final int MAX_VALUES = 100;
    static final int MAX_VALUE_LENGTH = 255;
    /** Folga para caber também na auditoria, que guarda as regras junto com o resto da configuração. */
    static final int MAX_JSON_LENGTH = 60_000;
    private static final Pattern NUMERIC = Pattern.compile("-?\\d+(\\.\\d+)?");

    private RuleValidator() {}

    static void validate(List<Rule> rules, Integer rolloutPercentage) {
        if (rolloutPercentage != null && (rolloutPercentage < 0 || rolloutPercentage > 100)) {
            throw new BadRequestException("rolloutPercentage deve ficar entre 0 e 100.");
        }
        if (rules == null) return;
        if (rules.size() > MAX_RULES) throw new BadRequestException("Use no máximo " + MAX_RULES + " regras por flag.");
        for (int i = 0; i < rules.size(); i++) {
            validate(rules.get(i), "Regra " + (i + 1) + ": ");
        }
        if (RuleListConverter.toJson(rules).length() > MAX_JSON_LENGTH) {
            throw new BadRequestException("As regras desta flag passam de 60.000 caracteres no total. Use menos valores.");
        }
    }

    private static void validate(Rule rule, String prefix) {
        if (rule == null) throw new BadRequestException(prefix + "regra vazia.");
        if (rule.attribute() == null || rule.attribute().isBlank()) throw new BadRequestException(prefix + "informe o atributo.");
        if (rule.attribute().length() > 64) throw new BadRequestException(prefix + "o atributo pode ter até 64 caracteres.");
        Optional<Operator> operator = Operator.fromJson(rule.operator());
        if (operator.isEmpty()) {
            throw new BadRequestException(prefix + "operador \"" + rule.operator()
                    + "\" desconhecido. Use equals, in, contains, greaterThan ou lessThan.");
        }
        List<String> values = rule.values();
        if (values == null || values.isEmpty()) throw new BadRequestException(prefix + "informe pelo menos um valor.");
        if (values.size() > MAX_VALUES) throw new BadRequestException(prefix + "use no máximo " + MAX_VALUES + " valores.");
        if (values.stream().anyMatch(Objects::isNull)) throw new BadRequestException(prefix + "valores não podem ser nulos.");
        if (values.stream().anyMatch(value -> value.length() > MAX_VALUE_LENGTH)) {
            throw new BadRequestException(prefix + "cada valor pode ter até " + MAX_VALUE_LENGTH + " caracteres.");
        }
        Operator op = operator.get();
        boolean singleValue = op == Operator.EQUALS || op == Operator.GREATER_THAN || op == Operator.LESS_THAN;
        if (singleValue && values.size() != 1) throw new BadRequestException(prefix + op.json() + " aceita exatamente um valor.");
        if ((op == Operator.GREATER_THAN || op == Operator.LESS_THAN) && !NUMERIC.matcher(values.getFirst()).matches()) {
            throw new BadRequestException(prefix + op.json() + " exige um número (ex.: 18 ou 2.5).");
        }
    }
}
