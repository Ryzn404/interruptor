package dev.interruptor.audit;

import dev.interruptor.projects.ProjectService;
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
    AuditService.AuditPage list(@PathVariable String projectKey,
            @RequestParam(required = false) String flagKey,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        return audit.list(projects.get(projectKey).getId(), flagKey, page, size);
    }
}
