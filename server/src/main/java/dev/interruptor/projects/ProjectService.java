package dev.interruptor.projects;

import dev.interruptor.audit.AuditAction;
import dev.interruptor.audit.AuditService;
import dev.interruptor.client.SdkAccessRevokedEvent;
import dev.interruptor.common.ConflictException;
import dev.interruptor.common.NotFoundException;
import dev.interruptor.flags.FlagConfig;
import dev.interruptor.flags.FlagConfigRepository;
import dev.interruptor.flags.FlagRepository;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class ProjectService {

    record NameSnapshot(String key, String name) {}

    record SdkKeySnapshot(String sdkKey) {}

    /** Ambientes criados com todo projeto novo, na ordem em que aparecem no painel. */
    private static final List<Map.Entry<String, String>> DEFAULT_ENVIRONMENTS = List.of(
            Map.entry("development", "Desenvolvimento"),
            Map.entry("staging", "Homologação"),
            Map.entry("production", "Produção"));

    private final ProjectRepository projects;
    private final EnvironmentRepository environments;
    private final FlagRepository flags;
    private final FlagConfigRepository configs;
    private final AuditService audit;
    private final ApplicationEventPublisher events;

    public ProjectService(ProjectRepository projects, EnvironmentRepository environments, FlagRepository flags,
            FlagConfigRepository configs, AuditService audit, ApplicationEventPublisher events) {
        this.projects = projects;
        this.environments = environments;
        this.flags = flags;
        this.configs = configs;
        this.audit = audit;
        this.events = events;
    }

    @Transactional(readOnly = true)
    public List<Project> list() {
        return projects.findAllByOrderByNameAsc();
    }

    @Transactional(readOnly = true)
    public Project get(String key) {
        return projects.findByKey(key).orElseThrow(() -> notFound(key));
    }

    /**
     * Toda mudança dentro de um projeto começa aqui: a próxima espera o commit desta e já parte do
     * resultado dela. Sem isso, duas criações iguais passariam pela mesma checagem e uma flag criada
     * junto com um ambiente ficaria sem configuração nele.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Project lock(String key) {
        return projects.findAndLockByKey(key).orElseThrow(() -> notFound(key));
    }

    private static NotFoundException notFound(String key) {
        return new NotFoundException("Projeto " + key + " não encontrado.");
    }

    public Project create(String key, String name) {
        if (projects.existsByKey(key)) throw new ConflictException("Já existe um projeto com a chave " + key + ".");
        Project project = projects.save(new Project(key, name));
        for (int i = 0; i < DEFAULT_ENVIRONMENTS.size(); i++) {
            var env = DEFAULT_ENVIRONMENTS.get(i);
            environments.save(new Environment(project, env.getKey(), env.getValue(), SdkKeys.generate(env.getKey()), i));
        }
        audit.record(key, null, null, AuditAction.PROJECT_CREATED, null, new NameSnapshot(key, name));
        return project;
    }

    public Project rename(String key, String name) {
        Project project = lock(key);
        NameSnapshot before = new NameSnapshot(key, project.getName());
        NameSnapshot after = new NameSnapshot(key, name);
        if (!before.equals(after)) {
            project.rename(name);
            audit.record(key, null, null, AuditAction.PROJECT_UPDATED, before, after);
        }
        return project;
    }

    /** Apaga tudo o que é do projeto, menos a auditoria, que registra também quem apagou. */
    public void delete(String key) {
        Project project = lock(key);
        audit.record(key, null, null, AuditAction.PROJECT_DELETED, new NameSnapshot(key, project.getName()), null);
        environments.findIdsByProjectId(project.getId()).forEach(this::revokeSdkAccess);
        projects.delete(project);
    }

    @Transactional(readOnly = true)
    public List<Environment> environments(Project project) {
        return environments.findByProjectIdOrderBySortOrderAsc(project.getId());
    }

    /** Os ambientes de todos os projetos, pelo id do projeto: a lista não faz uma consulta para cada um. */
    @Transactional(readOnly = true)
    public Map<Long, List<Environment>> environmentsByProject() {
        return environments.findAllInOrder().stream().collect(Collectors.groupingBy(e -> e.getProject().getId()));
    }

    @Transactional(readOnly = true)
    public Environment environment(Project project, String envKey) {
        return environments.findByProjectIdAndKey(project.getId(), envKey).orElseThrow(
                () -> new NotFoundException("Ambiente " + envKey + " não encontrado no projeto " + project.getKey() + "."));
    }

    public Environment createEnvironment(String projectKey, String key, String name) {
        Project project = lock(projectKey);
        if (environments.existsByProjectIdAndKey(project.getId(), key)) {
            throw new ConflictException("Já existe um ambiente com a chave " + key + " neste projeto.");
        }
        int order = environments(project).stream().mapToInt(Environment::getSortOrder).max().orElse(-1) + 1;
        Environment environment = environments.save(new Environment(project, key, name, SdkKeys.generate(key), order));
        flags.findByProjectIdOrderByKeyAsc(project.getId())
                .forEach(flag -> configs.save(FlagConfig.initial(flag, environment)));
        audit.record(projectKey, key, null, AuditAction.ENVIRONMENT_CREATED, null, new NameSnapshot(key, name));
        return environment;
    }

    public void deleteEnvironment(String projectKey, String envKey) {
        Project project = lock(projectKey);
        Environment environment = environment(project, envKey);
        audit.record(projectKey, envKey, null, AuditAction.ENVIRONMENT_DELETED,
                new NameSnapshot(envKey, environment.getName()), null);
        revokeSdkAccess(environment.getId());
        environments.delete(environment);
    }

    public Environment rotateSdkKey(String projectKey, String envKey) {
        Project project = lock(projectKey);
        Environment environment = environment(project, envKey);
        String before = environment.getSdkKey();
        environment.replaceSdkKey(SdkKeys.generate(envKey));
        audit.record(projectKey, envKey, null, AuditAction.SDK_KEY_ROTATED,
                new SdkKeySnapshot(SdkKeys.masked(before)), new SdkKeySnapshot(SdkKeys.masked(environment.getSdkKey())));
        revokeSdkAccess(environment.getId());
        return environment;
    }

    /** Depois do commit, os streams SSE abertos com a chave antiga são fechados. */
    private void revokeSdkAccess(long environmentId) {
        events.publishEvent(new SdkAccessRevokedEvent(environmentId));
    }
}
