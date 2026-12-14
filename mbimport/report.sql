-- Report row counts and disk usage before the staging tables are dropped.
-- Includes the temporary staging size to show the peak space used during import.

\pset footer off

\echo
\echo 'Rows'

SELECT what, rows 
FROM (
    SELECT 1 AS n, 'recordings' AS what, count(*) AS rows 
    FROM mb.recording

    UNION ALL 
    SELECT 2, 'with a release (for cover art)', count(*) 
    FROM mb.recording 
    WHERE release_gid IS NOT NULL

    UNION ALL 
    SELECT 3, 'with an ISRC', count(*) 
    FROM mb.recording 
    WHERE isrc IS NOT NULL

    UNION ALL 
    SELECT 4, 'artist credits', count(*) 
    FROM mb.artist_credit

    UNION ALL 
    SELECT 5, 'redirects', count(*) 
    FROM mb.recording_redirect
) counts 
ORDER BY n;

\echo 'Size of the index Chorae keeps (tables + search indexes)'

SELECT 
    c.relname AS table,
    pg_size_pretty(pg_relation_size(c.oid)) AS data,
    pg_size_pretty(pg_indexes_size(c.oid)) AS indexes,
    pg_size_pretty(pg_total_relation_size(c.oid)) AS total
FROM pg_class c 
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'mb' 
    AND c.relkind = 'r'
ORDER BY pg_total_relation_size(c.oid) DESC;

SELECT 
    pg_size_pretty(sum(pg_total_relation_size(c.oid))) AS "index total"
FROM pg_class c 
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'mb' 
    AND c.relkind = 'r';

SELECT 
    pg_size_pretty(pg_database_size(current_database())) AS "whole musicbrainz database right now";

SELECT 
    pg_size_pretty(sum(pg_total_relation_size(c.oid))) AS "staging (temporary, dropped next)"
FROM pg_class c 
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'mb_raw'
    AND c.relkind = 'r';