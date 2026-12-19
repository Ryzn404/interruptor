package dev.interruptor.audit;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AuditEventRepository extends JpaRepository<AuditEvent, Long> {

    Page<AuditEvent> findByProjectIdOrderByCreatedAtDescIdDesc(Long projectId, Pageable pageable);

    Page<AuditEvent> findByProjectIdAndFlagKeyOrderByCreatedAtDescIdDesc(Long projectId, String flagKey, Pageable pageable);
}
