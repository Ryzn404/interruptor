package dev.interruptor.flags;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FlagConfigRepository extends JpaRepository<FlagConfig, Long> {

    @Query("select c from FlagConfig c join fetch c.flag join fetch c.environment where c.flag.project.id = :projectId")
    List<FlagConfig> findAllInProject(@Param("projectId") Long projectId);

    @Query("select c from FlagConfig c join fetch c.flag where c.environment.id = :environmentId order by c.flag.key")
    List<FlagConfig> findAllInEnvironment(@Param("environmentId") Long environmentId);

    @Query("select c from FlagConfig c join fetch c.environment where c.flag.id = :flagId")
    List<FlagConfig> findAllByFlagId(@Param("flagId") Long flagId);

    /** Trava a linha até o commit: um PATCH simultâneo espera e parte do resultado deste. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<FlagConfig> findByFlagIdAndEnvironmentId(Long flagId, Long environmentId);
}
