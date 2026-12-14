-- Add indexes to an existing MusicBrainz index without importing the dump again.
-- Safe to run multiple times, since future imports create these indexes automatically.
-- Run from the project root:
--   docker compose exec -T mbdb psql -U postgres -d musicbrainz < mbimport/upgrade.sql

\set ON_ERROR_STOP on

SET client_min_messages = warning;
SET maintenance_work_mem = '512MB';

-- Replaced by the two indexes below.
DROP INDEX IF EXISTS mb.artist_credit_name_exact;
DROP INDEX IF EXISTS mb.artist_credit_names;
DROP FUNCTION IF EXISTS mb.norm_names(text[]);

-- Replaced by artist_credit_key_prefix, which also finds names by how they start.
DROP INDEX IF EXISTS mb.artist_credit_key;

-- Indexes not used anymore: searches find the artist first, then compare titles 
-- within their songs.
DROP INDEX IF EXISTS mb.recording_title_trgm;
DROP INDEX IF EXISTS mb.artist_credit_name_trgm;

CREATE OR REPLACE FUNCTION mb.name_key(text)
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

-- Apply the same normalization to every artist name in a credit.
CREATE OR REPLACE FUNCTION mb.name_keys(text[])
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

\echo 'Indexing artist names...'

-- Match either the full artist credit or any individual artist in it.
CREATE INDEX IF NOT EXISTS artist_credit_key_prefix
    ON mb.artist_credit (mb.name_key(name) text_pattern_ops);

CREATE INDEX IF NOT EXISTS artist_credit_keys
    ON mb.artist_credit USING gin (
        mb.name_keys(credited_names || artist_names)
    );

ANALYZE mb.artist_credit;

\echo 'Done.'