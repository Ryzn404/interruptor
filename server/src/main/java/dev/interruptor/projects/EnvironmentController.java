package dev.interruptor.projects;

import dev.interruptor.common.Keys;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/projects/{projectKey}/environments")
class EnvironmentController {

    record CreateEnvironmentRequest(
            @NotNull(message = "é obrigatória") @Size(max = 64, message = "use até 64 caracteres")
            @Pattern(regexp = Keys.PATTERN, message = Keys.MESSAGE) String key,
            @NotBlank(message = "é obrigatório") @Size(max = 120, message = "use até 120 caracteres") String name) {}

    record EnvironmentResponse(String key, String name, String sdkKey, long version) {
        static EnvironmentResponse of(Environment e) {
            return new EnvironmentResponse(e.getKey(), e.getName(), e.getSdkKey(), e.getRulesetVersion());
        }
    }

    private final ProjectService projects;

    EnvironmentController(ProjectService projects) {
        this.projects = projects;
    }

    @GetMapping
    List<EnvironmentResponse> list(@PathVariable String projectKey) {
        return projects.environments(projects.get(projectKey)).stream().map(EnvironmentResponse::of).toList();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    EnvironmentResponse create(@PathVariable String projectKey, @Valid @RequestBody CreateEnvironmentRequest request) {
        return EnvironmentResponse.of(projects.createEnvironment(projectKey, request.key(), request.name()));
    }

    @DeleteMapping("/{envKey}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String projectKey, @PathVariable String envKey) {
        projects.deleteEnvironment(projectKey, envKey);
    }

    @PostMapping("/{envKey}/sdk-key")
    EnvironmentResponse rotate(@PathVariable String projectKey, @PathVariable String envKey) {
        return EnvironmentResponse.of(projects.rotateSdkKey(projectKey, envKey));
    }
}
