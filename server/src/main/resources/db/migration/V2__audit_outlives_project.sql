-- O histórico fica quando o projeto é apagado: cada evento guarda a chave do projeto, sem chave estrangeira.
ALTER TABLE audit_event ADD COLUMN project_key VARCHAR(64);
UPDATE audit_event SET project_key = (SELECT p.project_key FROM project p WHERE p.id = audit_event.project_id);
DROP INDEX idx_audit_event_project;
ALTER TABLE audit_event DROP COLUMN project_id;
CREATE INDEX idx_audit_event_project ON audit_event (project_key, id);
