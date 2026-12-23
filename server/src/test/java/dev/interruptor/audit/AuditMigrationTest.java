package dev.interruptor.audit;

import static org.assertj.core.api.Assertions.assertThat;

import org.flywaydb.core.Flyway;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class AuditMigrationTest {

    /** Quem já usava o Interruptor não pode perder o histórico na atualização, nem depois de apagar o projeto. */
    @Test
    void oldEventsKeepTheirProjectAndOutliveIt() {
        JdbcDataSource database = new JdbcDataSource();
        database.setURL("jdbc:h2:mem:migracao-auditoria;DB_CLOSE_DELAY=-1");
        JdbcTemplate jdbc = new JdbcTemplate(database);
        Flyway.configure().dataSource(database).target("1").load().migrate();
        jdbc.update("INSERT INTO project (id, project_key, name, created_at) VALUES (7, 'loja', 'Loja', CURRENT_TIMESTAMP)");
        jdbc.update("INSERT INTO audit_event (project_id, actor, action, created_at) VALUES (7, 'ana', 'PROJECT_CREATED', CURRENT_TIMESTAMP)");

        Flyway.configure().dataSource(database).load().migrate();
        jdbc.update("DELETE FROM project");

        assertThat(jdbc.queryForList("SELECT project_key FROM audit_event WHERE actor = 'ana'", String.class)).containsExactly("loja");
    }
}
