-- Complete the version details with length (in minutes) and seeds (only had missing seeds noted).
ALTER TABLE mixtape_versions
    ADD COLUMN minutes integer,
    ADD COLUMN seeds   jsonb;

-- Get minutes and seeds from request into version.
UPDATE mixtape_versions v
SET minutes = (j.input->>'minutes')::int,
    seeds   = j.input->'seeds'
FROM generation_jobs j
WHERE j.result_version_id = v.id;