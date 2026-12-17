-- Run as migration owner with psql -v app_role=YOUR_EXISTING_APP_ROLE.
-- The role must be non-owner, NOSUPERUSER and NOBYPASSRLS.
GRANT USAGE ON SCHEMA public TO :"app_role";
GRANT SELECT,INSERT,UPDATE,DELETE ON pm_subjects,pm_records,pm_links,pm_sources,pm_observations,pm_constructs,pm_evidence_links,pm_jobs,pm_relationships,pm_messages,pm_grants,pm_runs TO :"app_role";
GRANT EXECUTE ON FUNCTION pm_ready_jobs() TO :"app_role";
