package dev.interruptor.projects;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EnvironmentRepository extends JpaRepository<Environment, Long> {

    List<Environment> findByProjectIdOrderBySortOrderAsc(Long projectId);

    @Query("select e from Environment e join fetch e.project order by e.sortOrder")
    List<Environment> findAllInOrder();

    Optional<Environment> findByProjectIdAndKey(Long projectId, String key);

    /** Só os ids, sem carregar as entidades: o projeto é apagado logo depois, em cascata no banco. */
    @Query("select e.id from Environment e where e.project.id = :projectId")
    List<Long> findIdsByProjectId(@Param("projectId") Long projectId);

    boolean existsByProjectIdAndKey(Long projectId, String key);

    @Query("select e from Environment e join fetch e.project where e.sdkKey = :sdkKey")
    Optional<Environment> findBySdkKey(@Param("sdkKey") String sdkKey);

    /**
     * Incremento atômico no banco: duas mudanças concorrentes no mesmo ambiente nunca
     * ficam com a mesma versão (o lock da linha serializa os UPDATEs).
     */
    @Modifying(flushAutomatically = true)
    @Query("update Environment e set e.rulesetVersion = e.rulesetVersion + 1 where e.id = :id")
    int bumpVersion(@Param("id") long id);

    @Query("select e.rulesetVersion from Environment e where e.id = :id")
    long currentVersion(@Param("id") long id);

    /** Vazio se a chave foi trocada ou o ambiente, apagado. */
    @Query("select e.rulesetVersion from Environment e where e.id = :id and e.sdkKey = :sdkKey")
    Optional<Long> currentVersion(@Param("id") long id, @Param("sdkKey") String sdkKey);
}
