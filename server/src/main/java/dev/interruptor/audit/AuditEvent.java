package dev.interruptor.audit;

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

    @Column(name = "project_id", nullable = false)
    private Long projectId;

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

    AuditEvent(Long projectId, String environmentKey, String flagKey, String actor, AuditAction action,
            String beforeState, String afterState) {
        this.projectId = projectId;
        this.environmentKey = environmentKey;
        this.flagKey = flagKey;
        this.actor = actor;
        this.action = action;
        this.beforeState = beforeState;
        this.afterState = afterState;
        this.createdAt = Instant.now();
    }

    public Long getId() {
        return id;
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
