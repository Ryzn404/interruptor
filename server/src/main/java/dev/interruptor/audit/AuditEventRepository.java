package dev.interruptor.audit;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AuditEventRepository extends JpaRepository<AuditEvent, Long>, JpaSpecificationExecutor<AuditEvent> {

    @Query("select distinct e.flagKey from AuditEvent e where e.projectKey = :projectKey and e.flagKey is not null order by e.flagKey")
    List<String> findFlagKeys(@Param("projectKey") String projectKey);
}
