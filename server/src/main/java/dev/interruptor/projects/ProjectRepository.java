package dev.interruptor.projects;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ProjectRepository extends JpaRepository<Project, Long> {

    Optional<Project> findByKey(String key);

    /** Trava a linha do projeto até o commit, para as mudanças dele acontecerem uma de cada vez. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Project p where p.key = :key")
    Optional<Project> findAndLockByKey(@Param("key") String key);

    boolean existsByKey(String key);

    List<Project> findAllByOrderByNameAsc();
}
