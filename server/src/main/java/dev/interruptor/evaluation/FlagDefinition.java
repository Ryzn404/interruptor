package dev.interruptor.evaluation;

import java.util.List;

/** Configuração de uma flag em um ambiente: o mesmo formato que o SDK recebe no ruleset. */
public record FlagDefinition(String key, boolean enabled, boolean defaultValue, int rolloutPercentage, List<Rule> rules) {}
