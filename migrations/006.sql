-- Application connections must use a non-owner, non-superuser role.
ALTER TABLE pm_subjects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pm_subject_scope ON pm_subjects;
CREATE POLICY pm_subject_scope ON pm_subjects
 USING (id = current_setting('psychmap.subject', true))
 WITH CHECK (id = current_setting('psychmap.subject', true));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pm_records','pm_links','pm_sources','pm_observations','pm_constructs','pm_evidence_links','pm_jobs','pm_relationships','pm_messages','pm_grants','pm_runs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('DROP POLICY IF EXISTS pm_subject_scope ON %I',t);
    EXECUTE format('CREATE POLICY pm_subject_scope ON %I USING (subject_id = current_setting(''psychmap.subject'', true)) WITH CHECK (subject_id = current_setting(''psychmap.subject'', true))',t);
  END LOOP;
END $$;
-- The dispatcher exposes only identifiers for ready work. The migration owner
-- must own pm_jobs and this function. Application roles must not own either.
CREATE OR REPLACE FUNCTION pm_ready_jobs()
RETURNS TABLE(subject_id text,id text)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
 SELECT j.subject_id,j.id FROM public.pm_jobs j
 WHERE j.status IN ('queued','retrying','claimed','processing') AND j.available_at<=now()
 ORDER BY j.available_at LIMIT 20
$$;
REVOKE ALL ON FUNCTION pm_ready_jobs() FROM PUBLIC;
