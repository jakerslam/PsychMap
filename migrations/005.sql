ALTER TABLE pm_records DROP CONSTRAINT IF EXISTS pm_records_kind_check;
ALTER TABLE pm_records ADD CONSTRAINT pm_records_kind_check CHECK
(kind IN ('grant','source','observation','construct','run','audit','job','relationship','hypothesis','plan','version'));
