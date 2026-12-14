-- Build the trimmed index in mb_new from the staging tables in mb_raw,
-- then swaps it in as mb.
--
-- Variables (set by import.sh):
--   keep_all  true keeps every recording, and false keeps only official
--   force     true skips the "did the import shrink?" check
--   dump      dump name, saved in mb.meta
--   mwm, wm   maintenance_work_mem and work_mem for this session

\set ON_ERROR_STOP on

SET client_min_messages = warning;
SET maintenance_work_mem = :'mwm';
SET work_mem = :'wm';
-- Read inside the DO block, where psql variables are not available.
SET mbimport.force = :'force';

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

DROP SCHEMA IF EXISTS mb_new CASCADE;
CREATE SCHEMA mb_new;

-- Normalize titles and artists for comparison: lowercase, accents removed.
CREATE FUNCTION mb_new.norm(text) 
RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ 
    SELECT lower(public.unaccent('public.unaccent'::regdictionary, $1)) 
$$;

-- Normalize artist names for exact lookups, matching normalize() in the app.
-- For example, "Bad Omens and Poppy" matches "Bad Omens & Poppy".
-- Do not call norm because mb_new is renamed to mb at the end.
CREATE FUNCTION mb_new.name_key(text) 
RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ 
    SELECT trim(regexp_replace(
        regexp_replace(
            regexp_replace(
                lower(public.unaccent('public.unaccent'::regdictionary, $1)),
                '[&+]', ' and ', 'g'
            ),
            '[‘’´`'']', '', 'g'
        ),
        '[^[:alnum:]]+', ' ', 'g'
    )) 
$$;

-- The same for every name in a credit.
CREATE FUNCTION mb_new.name_keys(text[]) 
RETURNS text[]
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ 
    SELECT array_agg(trim(regexp_replace(
        regexp_replace(
            regexp_replace(
                lower(public.unaccent('public.unaccent'::regdictionary, n)),
                '[&+]', ' and ', 'g'
            ),
            '[‘’´`'']', '', 'g'
        ),
        '[^[:alnum:]]+', ' ', 'g'
    )))
    FROM unnest($1) n 
$$;

\echo 'Ranking releases...'

-- Rank releases the same way release.ts does for cover arts.
-- Scored using the same logic from releaseBonus in score.ts.
-- MusicBrainz says status 1 means Official and primary type 1 is Album.
CREATE UNLOGGED TABLE mb_raw.rel AS
WITH dates AS (
    SELECT 
        release,
        min(lpad(y::text, 4, '0')
            || CASE WHEN m IS NULL THEN '' ELSE '-' || lpad(m::text, 2, '0')
            || CASE WHEN d IS NULL THEN '' ELSE '-' || lpad(d::text, 2, '0') END END) AS date
    FROM (
        SELECT * FROM mb_raw.release_country
        UNION ALL
        SELECT * FROM mb_raw.release_unknown_country
    ) all_dates
    WHERE y IS NOT NULL
    GROUP BY release
),
not_plain AS (
    SELECT DISTINCT release_group 
    FROM mb_raw.release_group_secondary_type_join
),
flags AS (
    SELECT r.id, r.gid, rg.gid AS rg_gid, rg.type AS primary_type,
           (r.status IS NULL OR r.status = 1) AS official,
           np.release_group IS NULL AS plain,
           dates.date
    FROM mb_raw.release r
    JOIN mb_raw.release_group rg ON rg.id = r.release_group
    LEFT JOIN not_plain np ON np.release_group = r.release_group
    LEFT JOIN dates ON dates.release = r.id
)
SELECT id, gid, rg_gid, date,
       CASE WHEN official AND plain AND primary_type = 1 THEN 0
            WHEN official AND plain THEN 1
            WHEN official THEN 2
            ELSE 3 END AS rank,
       CASE WHEN official AND plain AND primary_type = 1 THEN 0.1
            WHEN official AND plain AND primary_type IS NOT NULL THEN 0.05
            ELSE 0 END AS bonus
FROM flags;

\echo 'Choosing one release per recording...'

-- Pick the best-ranked release for each recording.
-- Keep the best release bonus and earliest date across all its releases.
CREATE UNLOGGED TABLE mb_raw.rec_best AS
SELECT DISTINCT ON (t.recording)
    t.recording, r.gid AS release_gid, r.rg_gid, r.rank,
    max(r.bonus) OVER w AS bonus,
    min(r.date) OVER w AS first_date
FROM mb_raw.track t
JOIN mb_raw.medium m ON m.id = t.medium
JOIN mb_raw.rel r ON r.id = m.release
WINDOW w AS (PARTITION BY t.recording)
ORDER BY 
    t.recording, 
    r.rank, 
    coalesce(r.date, '9999'), 
    r.id;

\echo 'Building recordings...'

CREATE TABLE mb_new.recording AS
SELECT rec.id,
       rec.gid,
       rec.name AS title,
       NULLIF(rec.comment, '') AS comment,
       rec.artist_credit,
       rec.length AS length_ms,
       isrc.isrc,
       best.release_gid,
       best.rg_gid AS release_group_gid,
       coalesce(best.bonus, 0)::real AS release_bonus,
       best.first_date AS first_release_date
FROM mb_raw.recording rec
LEFT JOIN mb_raw.rec_best best ON best.recording = rec.id
LEFT JOIN (
    SELECT recording, min(isrc) AS isrc 
    FROM mb_raw.isrc 
    GROUP BY recording
) isrc ON isrc.recording = rec.id
WHERE :keep_all OR (NOT rec.video AND best.rank <= 2);

\echo 'Building artist credits...'

CREATE TABLE mb_new.artist_credit AS
SELECT 
    ac.id,
    ac.name,
    array_agg(a.gid ORDER BY acn.position) AS artist_gids,
    array_agg(a.name ORDER BY acn.position) AS artist_names,
    array_agg(acn.name ORDER BY acn.position) AS credited_names,
    array_agg(acn.join_phrase ORDER BY acn.position) AS join_phrases
FROM mb_raw.artist_credit ac
JOIN mb_raw.artist_credit_name acn ON acn.artist_credit = ac.id
JOIN mb_raw.artist a ON a.id = acn.artist
WHERE ac.id IN (
    SELECT DISTINCT artist_credit 
    FROM mb_new.recording
)
GROUP BY ac.id, ac.name;

\echo 'Building redirects for merged recordings...'

CREATE TABLE mb_new.recording_redirect AS
SELECT 
    g.gid AS old_gid, 
    r.gid
FROM mb_raw.recording_gid_redirect g
JOIN mb_raw.recording r ON r.id = g.new_id;

CREATE TABLE mb_new.meta AS
SELECT 
    :'dump'::text AS dump, 
    now() AS imported_at, 
    :keep_all AS keep_all;

\echo 'Indexing...'

ALTER TABLE mb_new.recording ADD PRIMARY KEY (id);
CREATE UNIQUE INDEX ON mb_new.recording (gid);
CREATE INDEX ON mb_new.recording (artist_credit);
CREATE INDEX recording_title_trgm 
    ON mb_new.recording USING gin (mb_new.norm(title) gin_trgm_ops);

ALTER TABLE mb_new.artist_credit ADD PRIMARY KEY (id);
CREATE INDEX artist_credit_name_trgm 
    ON mb_new.artist_credit USING gin (mb_new.norm(name) gin_trgm_ops);

-- Exact name lookups so the search becomes faster.
-- By the whole credit or any artist in it.
-- e.g. "Bad Omens" also finds "Bad Omens & Poppy".
CREATE INDEX artist_credit_key 
    ON mb_new.artist_credit (mb_new.name_key(name));
CREATE INDEX artist_credit_keys 
    ON mb_new.artist_credit USING gin (
        mb_new.name_keys(credited_names || artist_names)
    );

ALTER TABLE mb_new.recording_redirect ADD PRIMARY KEY (old_gid);

ANALYZE mb_new.recording;
ANALYZE mb_new.artist_credit;
ANALYZE mb_new.recording_redirect;

\echo 'Checking the new index against the current one...'

-- Reject an unexpectedly smaller import, which usually indicates an
-- incomplete dump rather than a genuine loss of recordings.
DO $check$
DECLARE
    old_count bigint;
    new_count bigint := (SELECT count(*) FROM mb_new.recording);
BEGIN
    IF to_regclass('mb.recording') IS NULL THEN 
        RETURN; 
    END IF;

    old_count := (SELECT count(*) FROM mb.recording);

    IF new_count < old_count * 0.95 
        AND NOT current_setting('mbimport.force')::boolean THEN
            RAISE EXCEPTION 
                'New index has % recordings, the current one has %. Keeping the current one. Set FORCE=1 to replace it anyway.',
                new_count, 
                old_count;
    END IF;
END
$check$;

\echo 'Swapping in the new index...'

BEGIN;

DROP SCHEMA IF EXISTS mb CASCADE;
ALTER SCHEMA mb_new RENAME TO mb;

COMMIT;