package dev.interruptor.audit;

import dev.interruptor.projects.ProjectService;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AuditController {

    private final AuditService audit;
    private final ProjectService projects;

    AuditController(AuditService audit, ProjectService projects) {
        this.audit = audit;
        this.projects = projects;
    }

    @GetMapping("/api/admin/projects/{projectKey}/audit")
    AuditService.AuditPage ofProject(@PathVariable String projectKey,
            @RequestParam(required = false) String flagKey,
            @RequestParam(required = false) Long before,
            @RequestParam(defaultValue = "50") int size) {
        projects.get(projectKey);
        return audit.list(projectKey, flagKey, before, size);
    }

    @GetMapping("/api/admin/projects/{projectKey}/audit/flags")
    List<String> flagKeysOfProject(@PathVariable String projectKey) {
        projects.get(projectKey);
        return audit.flagKeys(projectKey);
    }

    /** Tudo, inclusive usuários criados e projetos que já foram apagados. Só ADMIN (regra em SecurityConfig). */
    @GetMapping("/api/admin/audit")
    AuditService.AuditPage all(@RequestParam(required = false) String projectKey,
            @RequestParam(required = false) String flagKey,
            @RequestParam(required = false) Long before,
            @RequestParam(defaultValue = "50") int size) {
        return audit.list(projectKey, flagKey, before, size);
    }
}
