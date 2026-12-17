ALTER TABLE pm_records DROP CONSTRAINT IF EXISTS pm_records_kind_check;
ALTER TABLE pm_records ADD CONSTRAINT pm_records_kind_check CHECK
(kind IN ('grant','source','observation','construct','run','audit','job','relationship','hypothesis'));
CREATE TABLE IF NOT EXISTS pm_relationships (
 subject_id text NOT NULL, id text NOT NULL, source_id text NOT NULL, target_id text NOT NULL,
 PRIMARY KEY(subject_id,id),
 FOREIGN KEY(subject_id,source_id) REFERENCES pm_constructs(subject_id,id) ON DELETE CASCADE,
 FOREIGN KEY(subject_id,target_id) REFERENCES pm_constructs(subject_id,id) ON DELETE CASCADE
);
