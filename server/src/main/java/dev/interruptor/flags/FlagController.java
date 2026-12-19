package dev.interruptor.flags;

import dev.interruptor.common.Keys;
import dev.interruptor.evaluation.Rule;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/projects/{projectKey}/flags")
class FlagController {

    record CreateFlagRequest(
            @NotNull(message = "é obrigatória") @Size(max = 64, message = "use até 64 caracteres")
            @Pattern(regexp = Keys.PATTERN, message = Keys.MESSAGE) String key,
            @NotBlank(message = "é obrigatório") @Size(max = 120, message = "use até 120 caracteres") String name,
            @Size(max = 500, message = "use até 500 caracteres") String description) {}

    record UpdateFlagRequest(
            @NotBlank(message = "é obrigatório") @Size(max = 120, message = "use até 120 caracteres") String name,
            @Size(max = 500, message = "use até 500 caracteres") String description) {}

    record PatchConfigRequest(Boolean enabled, Boolean defaultValue, Integer rolloutPercentage, List<Rule> rules) {}

    private final FlagService flags;

    FlagController(FlagService flags) {
        this.flags = flags;
    }

    @GetMapping
    List<FlagResponse> list(@PathVariable String projectKey) {
        return flags.list(projectKey);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    FlagResponse create(@PathVariable String projectKey, @Valid @RequestBody CreateFlagRequest request) {
        return flags.create(projectKey, request.key(), request.name(), request.description());
    }

    @GetMapping("/{flagKey}")
    FlagResponse get(@PathVariable String projectKey, @PathVariable String flagKey) {
        return flags.get(projectKey, flagKey);
    }

    @PutMapping("/{flagKey}")
    FlagResponse update(@PathVariable String projectKey, @PathVariable String flagKey,
            @Valid @RequestBody UpdateFlagRequest request) {
        return flags.describe(projectKey, flagKey, request.name(), request.description());
    }

    @DeleteMapping("/{flagKey}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String projectKey, @PathVariable String flagKey) {
        flags.delete(projectKey, flagKey);
    }

    @PatchMapping("/{flagKey}/environments/{envKey}")
    FlagResponse patchConfig(@PathVariable String projectKey, @PathVariable String flagKey, @PathVariable String envKey,
            @RequestBody PatchConfigRequest request) {
        return flags.patchConfig(projectKey, flagKey, envKey, new FlagService.ConfigPatch(
                request.enabled(), request.defaultValue(), request.rolloutPercentage(), request.rules()));
    }
}
