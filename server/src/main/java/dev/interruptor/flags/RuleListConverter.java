package dev.interruptor.flags;

import dev.interruptor.evaluation.Rule;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import java.util.List;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** Grava a lista de regras como JSON numa coluna de texto. */
@Converter
class RuleListConverter implements AttributeConverter<List<Rule>, String> {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<Rule>> TYPE = new TypeReference<>() {};

    @Override
    public String convertToDatabaseColumn(List<Rule> rules) {
        return toJson(rules == null ? List.of() : rules);
    }

    static String toJson(List<Rule> rules) {
        return JSON.writeValueAsString(rules);
    }

    @Override
    public List<Rule> convertToEntityAttribute(String json) {
        return json == null || json.isBlank() ? List.of() : JSON.readValue(json, TYPE);
    }
}
