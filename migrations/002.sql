CREATE TABLE IF NOT EXISTS pm_subjects (id text PRIMARY KEY);
CREATE TABLE IF NOT EXISTS pm_records (
 subject_id text NOT NULL REFERENCES pm_subjects(id),
 kind text NOT NULL CHECK (kind IN ('grant','source','observation','construct','run','audit','job')),
 id text NOT NULL,
 payload text NOT NULL,
 PRIMARY KEY(subject_id,kind,id)
);
CREATE TABLE IF NOT EXISTS pm_links (
 subject_id text NOT NULL,
 from_kind text NOT NULL, from_id text NOT NULL,
 to_kind text NOT NULL, to_id text NOT NULL,
 PRIMARY KEY(subject_id,from_kind,from_id,to_kind,to_id),
 FOREIGN KEY(subject_id,from_kind,from_id) REFERENCES pm_records(subject_id,kind,id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(subject_id,to_kind,to_id) REFERENCES pm_records(subject_id,kind,id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE IF NOT EXISTS pm_jobs (
 subject_id text NOT NULL, id text NOT NULL, status text NOT NULL,
 available_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(subject_id,id),
 FOREIGN KEY(subject_id) REFERENCES pm_subjects(id)
);
CREATE INDEX IF NOT EXISTS pm_jobs_ready ON pm_jobs(status,available_at);
CREATE INDEX IF NOT EXISTS pm_links_target ON pm_links(subject_id,to_kind,to_id);
-- Typed projections provide relational access and enforce source ownership.
CREATE TABLE IF NOT EXISTS pm_sources (
 subject_id text NOT NULL, id text NOT NULL, external_id text NOT NULL, app text NOT NULL,
 PRIMARY KEY(subject_id,id), UNIQUE(subject_id,app,external_id),
 FOREIGN KEY(subject_id) REFERENCES pm_subjects(id)
);
CREATE TABLE IF NOT EXISTS pm_observations (
 subject_id text NOT NULL, id text NOT NULL, source_id text NOT NULL, domain text NOT NULL,
 PRIMARY KEY(subject_id,id), FOREIGN KEY(subject_id,source_id) REFERENCES pm_sources(subject_id,id)
);
CREATE INDEX IF NOT EXISTS pm_observations_domain ON pm_observations(subject_id,domain);
CREATE TABLE IF NOT EXISTS pm_constructs (
 subject_id text NOT NULL REFERENCES pm_subjects(id), id text NOT NULL, domain text NOT NULL,
 PRIMARY KEY(subject_id,id)
);
CREATE TABLE IF NOT EXISTS pm_evidence_links (
 subject_id text NOT NULL, construct_id text NOT NULL, observation_id text NOT NULL,
 PRIMARY KEY(subject_id,construct_id,observation_id),
 FOREIGN KEY(subject_id,construct_id) REFERENCES pm_constructs(subject_id,id) ON DELETE CASCADE,
 FOREIGN KEY(subject_id,observation_id) REFERENCES pm_observations(subject_id,id) ON DELETE CASCADE
);
