CREATE TABLE IF NOT EXISTS pm_messages (
 subject_id text NOT NULL, source_id text NOT NULL, message_id text NOT NULL,
 position integer NOT NULL, speaker text NOT NULL CHECK (speaker IN ('human','assistant','tool')),
 PRIMARY KEY(subject_id,source_id,message_id),
 UNIQUE(subject_id,source_id,position),
 FOREIGN KEY(subject_id,source_id) REFERENCES pm_sources(subject_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS pm_grants (
 subject_id text NOT NULL REFERENCES pm_subjects(id), id text NOT NULL, app text NOT NULL,
 expires_at timestamptz NOT NULL, revoked boolean NOT NULL, PRIMARY KEY(subject_id,id)
);
CREATE INDEX IF NOT EXISTS pm_grants_app ON pm_grants(subject_id,app);
CREATE TABLE IF NOT EXISTS pm_runs (
 subject_id text NOT NULL REFERENCES pm_subjects(id), id text NOT NULL,
 engine text NOT NULL, version text NOT NULL, PRIMARY KEY(subject_id,id)
);
