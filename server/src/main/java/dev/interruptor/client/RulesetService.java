package dev.interruptor.client;

import dev.interruptor.evaluation.EvaluationResult;
import dev.interruptor.evaluation.Evaluator;
import dev.interruptor.evaluation.FlagDefinition;
import dev.interruptor.flags.FlagConfig;
import dev.interruptor.flags.FlagConfigRepository;
import dev.interruptor.projects.EnvironmentRepository;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Monta o ruleset de um ambiente e avalia flags no servidor, para quem não usa o SDK. */
@Service
@Transactional(readOnly = true)
public class RulesetService {

    /** O mesmo formato do tipo {@code Ruleset} do SDK TypeScript. */
    public record Ruleset(String project, String environment, long version, Map<String, FlagDefinition> flags) {}

    public record Evaluation(String environment, long version, Map<String, EvaluationResult> results) {}

    private final EnvironmentRepository environments;
    private final FlagConfigRepository configs;

    public RulesetService(EnvironmentRepository environments, FlagConfigRepository configs) {
        this.environments = environments;
        this.configs = configs;
    }

    public long currentVersion(long environmentId) {
        return environments.currentVersion(environmentId);
    }

    /**
     * Recebe a versão lida antes das flags. Se uma mudança entrar no meio, o conteúdo sai mais novo
     * que o rótulo e o cliente só busca de novo; na ordem inversa, conteúdo velho ficaria guardado
     * com a versão nova e o cliente nunca mais atualizaria.
     */
    public Ruleset ruleset(SdkPrincipal sdk, long version) {
        return new Ruleset(sdk.projectKey(), sdk.environmentKey(), version, definitions(sdk.environmentId()));
    }

    /** Sem {@code flagKeys}, avalia todas as flags do ambiente. */
    public Evaluation evaluate(SdkPrincipal sdk, Map<String, ?> context, List<String> flagKeys) {
        long version = currentVersion(sdk.environmentId());
        Map<String, FlagDefinition> flags = definitions(sdk.environmentId());
        Collection<String> keys = flagKeys == null ? flags.keySet() : flagKeys;
        Map<String, EvaluationResult> results = new LinkedHashMap<>();
        keys.stream().filter(Objects::nonNull)
                .forEach(key -> results.put(key, Evaluator.evaluate(flags.get(key), context, false)));
        return new Evaluation(sdk.environmentKey(), version, results);
    }

    private Map<String, FlagDefinition> definitions(long environmentId) {
        Map<String, FlagDefinition> flags = new LinkedHashMap<>();
        for (FlagConfig config : configs.findAllInEnvironment(environmentId)) {
            flags.put(config.getFlag().getKey(), config.toDefinition());
        }
        return flags;
    }
}
