package dev.interruptor.flags;

import dev.interruptor.audit.AuditAction;
import dev.interruptor.audit.AuditService;
import dev.interruptor.common.ConflictException;
import dev.interruptor.common.NotFoundException;
import dev.interruptor.evaluation.Rule;
import dev.interruptor.projects.Environment;
import dev.interruptor.projects.Project;
import dev.interruptor.projects.ProjectService;
import dev.interruptor.projects.RulesetVersions;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class FlagService {

    public record ConfigPatch(Boolean enabled, Boolean defaultValue, Integer rolloutPercentage, List<Rule> rules) {}

    record FlagSnapshot(String key, String name, String description) {
        static FlagSnapshot of(Flag f) {
            return new FlagSnapshot(f.getKey(), f.getName(), f.getDescription());
        }
    }

    record ConfigSnapshot(boolean enabled, boolean defaultValue, int rolloutPercentage, List<Rule> rules) {
        static ConfigSnapshot of(FlagConfig c) {
            return new ConfigSnapshot(c.isEnabled(), c.isDefaultValue(), c.getRolloutPercentage(), c.getRules());
        }
    }

    private final ProjectService projects;
    private final FlagRepository flags;
    private final FlagConfigRepository configs;
    private final RulesetVersions versions;
    private final AuditService audit;

    public FlagService(ProjectService projects, FlagRepository flags, FlagConfigRepository configs,
            RulesetVersions versions, AuditService audit) {
        this.projects = projects;
        this.flags = flags;
        this.configs = configs;
        this.versions = versions;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public List<FlagResponse> list(String projectKey) {
        Project project = projects.get(projectKey);
        List<Environment> environments = projects.environments(project);
        Map<Long, List<FlagConfig>> configsByFlag = configs.findAllInProject(project.getId()).stream()
                .collect(Collectors.groupingBy(c -> c.getFlag().getId()));
        return flags.findByProjectIdOrderByKeyAsc(project.getId()).stream()
                .map(flag -> response(flag, environments, configsByFlag.getOrDefault(flag.getId(), List.of())))
                .toList();
    }

    @Transactional(readOnly = true)
    public FlagResponse get(String projectKey, String flagKey) {
        Project project = projects.get(projectKey);
        return response(project, flag(project, flagKey));
    }

    public FlagResponse create(String projectKey, String key, String name, String description) {
        Project project = projects.get(projectKey);
        if (flags.existsByProjectIdAndKey(project.getId(), key)) {
            throw new ConflictException("Já existe uma flag com a chave " + key + " neste projeto.");
        }
        Flag flag = flags.save(new Flag(project, key, name, description == null ? "" : description));
        for (Environment environment : projects.environments(project)) {
            configs.save(FlagConfig.initial(flag, environment));
            versions.bump(environment.getId());
        }
        audit.record(project.getId(), null, key, AuditAction.FLAG_CREATED, null, FlagSnapshot.of(flag));
        return response(project, flag);
    }

    public FlagResponse describe(String projectKey, String flagKey, String name, String description) {
        Project project = projects.get(projectKey);
        Flag flag = flag(project, flagKey);
        FlagSnapshot before = FlagSnapshot.of(flag);
        flag.describe(name, description == null ? "" : description);
        audit.record(project.getId(), null, flagKey, AuditAction.FLAG_UPDATED, before, FlagSnapshot.of(flag));
        return response(project, flag);
    }

    public void delete(String projectKey, String flagKey) {
        Project project = projects.get(projectKey);
        Flag flag = flag(project, flagKey);
        audit.record(project.getId(), null, flagKey, AuditAction.FLAG_DELETED, FlagSnapshot.of(flag), null);
        flags.delete(flag);
        projects.environments(project).forEach(environment -> versions.bump(environment.getId()));
    }

    /** Altera só os campos enviados. Um PATCH que não muda nada não gera versão nem auditoria. */
    public FlagResponse patchConfig(String projectKey, String flagKey, String envKey, ConfigPatch patch) {
        Project project = projects.get(projectKey);
        Flag flag = flag(project, flagKey);
        Environment environment = projects.environment(project, envKey);
        RuleValidator.validate(patch.rules(), patch.rolloutPercentage());
        FlagConfig config = configs.findByFlagIdAndEnvironmentId(flag.getId(), environment.getId())
                .orElseThrow(() -> new NotFoundException("Configuração da flag " + flagKey + " não encontrada em " + envKey + "."));

        ConfigSnapshot before = ConfigSnapshot.of(config);
        config.apply(patch.enabled(), patch.defaultValue(), patch.rolloutPercentage(), patch.rules());
        ConfigSnapshot after = ConfigSnapshot.of(config);
        if (!before.equals(after)) {
            config.touch();
            versions.bump(environment.getId());
            audit.record(project.getId(), envKey, flagKey, AuditAction.FLAG_CONFIG_UPDATED, before, after);
        }
        return response(project, flag);
    }

    private Flag flag(Project project, String flagKey) {
        return flags.findByProjectIdAndKey(project.getId(), flagKey).orElseThrow(
                () -> new NotFoundException("Flag " + flagKey + " não encontrada no projeto " + project.getKey() + "."));
    }

    private FlagResponse response(Project project, Flag flag) {
        List<FlagConfig> flagConfigs = configs.findAllInProject(project.getId()).stream()
                .filter(c -> c.getFlag().getId().equals(flag.getId()))
                .toList();
        return response(flag, projects.environments(project), flagConfigs);
    }

    private static FlagResponse response(Flag flag, List<Environment> environments, List<FlagConfig> flagConfigs) {
        Map<Long, FlagConfig> byEnvironment = flagConfigs.stream()
                .collect(Collectors.toMap(c -> c.getEnvironment().getId(), Function.identity()));
        Map<String, FlagResponse.ConfigResponse> configsByKey = new LinkedHashMap<>();
        for (Environment environment : environments) {
            FlagConfig config = byEnvironment.get(environment.getId());
            if (config != null) configsByKey.put(environment.getKey(), FlagResponse.ConfigResponse.of(config));
        }
        return new FlagResponse(flag.getKey(), flag.getName(), flag.getDescription(), flag.getCreatedAt(), configsByKey);
    }
}
