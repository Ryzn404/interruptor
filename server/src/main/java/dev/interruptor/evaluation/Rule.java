package dev.interruptor.evaluation;

import java.util.List;

/**
 * Condição de público-alvo, por exemplo {@code country in [BR, PT]}. O operador fica como texto
 * para que um operador desconhecido (versão mais nova) apenas não bata, em vez de quebrar a leitura.
 */
public record Rule(String attribute, String operator, List<String> values) {}
