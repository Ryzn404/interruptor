package dev.interruptor.projects;

import dev.interruptor.client.RulesetChangedEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Sobe a versão do ruleset de um ambiente e avisa quem estiver ouvindo (SSE), após o commit. */
@Component
public class RulesetVersions {

    private final EnvironmentRepository environments;
    private final ApplicationEventPublisher events;

    public RulesetVersions(EnvironmentRepository environments, ApplicationEventPublisher events) {
        this.environments = environments;
        this.events = events;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void bump(long environmentId) {
        environments.bumpVersion(environmentId);
        events.publishEvent(new RulesetChangedEvent(environmentId, environments.currentVersion(environmentId)));
    }
}
