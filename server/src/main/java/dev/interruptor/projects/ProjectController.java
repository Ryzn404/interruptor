package dev.interruptor.projects;

import dev.interruptor.common.Keys;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/projects")
class ProjectController {

    record CreateProjectRequest(
            @NotNull(message = "é obrigatória") @Size(max = 64, message = "use até 64 caracteres")
            @Pattern(regexp = Keys.PATTERN, message = Keys.MESSAGE) String key,
            @NotBlank(message = "é obrigatório") @Size(max = 120, message = "use até 120 caracteres") String name) {}

    record RenameProjectRequest(
            @NotBlank(message = "é obrigatório") @Size(max = 120, message = "use até 120 caracteres") String name) {}

    record EnvironmentSummary(String key, String name) {}

    record ProjectResponse(String key, String name, Instant createdAt, List<EnvironmentSummary> environments) {}

    private final ProjectService projects;

    ProjectController(ProjectService projects) {
        this.projects = projects;
    }

    @GetMapping
    List<ProjectResponse> list() {
        List<Project> all = projects.list();
        Map<Long, List<Environment>> environments = projects.environmentsByProject();
        return all.stream().map(p -> response(p, environments.getOrDefault(p.getId(), List.of()))).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    ProjectResponse create(@Valid @RequestBody CreateProjectRequest request) {
        return response(projects.create(request.key(), request.name()));
    }

    @GetMapping("/{projectKey}")
    ProjectResponse get(@PathVariable String projectKey) {
        return response(projects.get(projectKey));
    }

    @PutMapping("/{projectKey}")
    ProjectResponse rename(@PathVariable String projectKey, @Valid @RequestBody RenameProjectRequest request) {
        return response(projects.rename(projectKey, request.name()));
    }

    @DeleteMapping("/{projectKey}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String projectKey) {
        projects.delete(projectKey);
    }

    private ProjectResponse response(Project project) {
        return response(project, projects.environments(project));
    }

    private static ProjectResponse response(Project project, List<Environment> environments) {
        return new ProjectResponse(project.getKey(), project.getName(), project.getCreatedAt(),
                environments.stream().map(e -> new EnvironmentSummary(e.getKey(), e.getName())).toList());
    }
}
