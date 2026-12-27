package dev.interruptor.audit;

import dev.interruptor.common.Timestamps;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Quem mudou o quê e quando, com o estado antes e depois em JSON. */
@Entity
@Table(name = "audit_event")
public class AuditEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Só a chave, sem ligação com a tabela: o histórico fica quando o projeto é apagado. */
    @Column(name = "project_key", length = 64)
    private String projectKey;

    @Column(name = "environment_key", length = 64)
    private String environmentKey;

    @Column(name = "flag_key", length = 64)
    private String flagKey;

    @Column(nullable = false, length = 64)
    private String actor;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(nullable = false, length = 32)
    private AuditAction action;

    @Column(name = "before_state", length = 65535)
    private String beforeState;

    @Column(name = "after_state", length = 65535)
    private String afterState;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected AuditEvent() {}

    AuditEvent(String projectKey, String environmentKey, String flagKey, String actor, AuditAction action,
            String beforeState, String afterState) {
        this.projectKey = projectKey;
        this.environmentKey = environmentKey;
        this.flagKey = flagKey;
        this.actor = actor;
        this.action = action;
        this.beforeState = beforeState;
        this.afterState = afterState;
        this.createdAt = Timestamps.now();
    }

    public Long getId() {
        return id;
    }

    public String getProjectKey() {
        return projectKey;
    }

    public String getEnvironmentKey() {
        return environmentKey;
    }

    public String getFlagKey() {
        return flagKey;
    }

    public String getActor() {
        return actor;
    }

    public AuditAction getAction() {
        return action;
    }

    public String getBeforeState() {
        return beforeState;
    }

    public String getAfterState() {
        return afterState;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
