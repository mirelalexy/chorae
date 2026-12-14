-- Create temporary staging tables with only the columns needed by load-table.sh. 
-- Dropped once the index is built.
SET client_min_messages = warning;

DROP SCHEMA IF EXISTS mb_raw CASCADE;
CREATE SCHEMA mb_raw;

CREATE UNLOGGED TABLE mb_raw.recording (
    id int, 
    gid uuid, 
    name text,
    artist_credit int, 
    length int, 
    comment text, 
    video boolean
);

CREATE UNLOGGED TABLE mb_raw.artist_credit (
    id int, 
    name text
);

CREATE UNLOGGED TABLE mb_raw.artist_credit_name (
    artist_credit int, 
    position smallint, 
    artist int, 
    name text, 
    join_phrase text
);

CREATE UNLOGGED TABLE mb_raw.artist (
    id int, 
    gid uuid, 
    name text
);

CREATE UNLOGGED TABLE mb_raw.track (
    recording int, 
    medium int
);

CREATE UNLOGGED TABLE mb_raw.medium (
    id int, 
    release int
);

CREATE UNLOGGED TABLE mb_raw.release (
    id int, 
    gid uuid, 
    release_group int,
    status int
);

CREATE UNLOGGED TABLE mb_raw.release_group (
    id int, 
    gid uuid, 
    type int
);

CREATE UNLOGGED TABLE mb_raw.release_group_secondary_type_join (
    release_group int
);

CREATE UNLOGGED TABLE mb_raw.release_country (
    release int, 
    y smallint, 
    m smallint, 
    d smallint
);

CREATE UNLOGGED TABLE mb_raw.release_unknown_country (
    release int, 
    y smallint, 
    m smallint, 
    d smallint
);

CREATE UNLOGGED TABLE mb_raw.isrc (
    recording int,
    isrc text
);

CREATE UNLOGGED TABLE mb_raw.recording_gid_redirect (
    gid uuid, 
    new_id int
);