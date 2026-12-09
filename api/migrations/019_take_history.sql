-- The version this take was created from. NULL for the first take.
ALTER TABLE mixtape_versions
  ADD COLUMN based_on_version_id uuid REFERENCES mixtape_versions(id) ON DELETE SET NULL;

-- Before takes could be restored, each new take was made from the one before it.
UPDATE mixtape_versions v
SET based_on_version_id = p.id
FROM mixtape_versions p
WHERE v.source = 'feedback'
  AND p.mixtape_id = v.mixtape_id
  AND p.version_number = v.version_number - 1;

-- Highest version number ever assigned to this mixtape, so deleted version numbers are never reused.
ALTER TABLE mixtapes ADD COLUMN last_version_number integer NOT NULL DEFAULT 0;

-- Initialize the counter using each mixtape's highest existing version number.
UPDATE mixtapes m
SET last_version_number = coalesce((SELECT max(version_number) FROM mixtape_versions WHERE mixtape_id = m.id), 0);