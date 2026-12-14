#!/usr/bin/env bash
# Called by tar for each selectd table in the dump.
# Keeps only the columns Chorae needs.
# Column positions follow MusicBrainz's CreateTables.sql definitions, the dump has no headers.
# Streams them straight into Postgres, so nothing is unpacked to disk.

set -euo pipefail

table="$(basename "$TAR_FILENAME")"

case "$table" in
    recording)                         fields="1-6,9"   ;; # id, gid, name, artist_credit, length, comment, video
    artist_credit)                     fields="1,2"     ;; # id, name
    artist_credit_name)                fields="1-5"     ;; # artist_credit, position, artist, name, join_phrase
    artist)                            fields="1-3"     ;; # id, gid, name
    track)                             fields="3,4"     ;; # recording, medium
    medium)                            fields="1,2"     ;; # id, release
    release)                           fields="1,2,5,6" ;; # id, gid, release_group, status
    release_group)                     fields="1,2,5"   ;; # id, gid, type
    release_group_secondary_type_join) fields="1"       ;; # release_group
    release_country)                   fields="1,3,4,5" ;; # release, year, month, day
    release_unknown_country)           fields="1-4"     ;; # release, year, month, day
    isrc)                              fields="2,3"     ;; # recording, isrc
    recording_gid_redirect)            fields="1,2"     ;; # gid, new_id
    *) cat > /dev/null; exit 0 ;;
esac

echo "  loading $table..."
cut -f "$fields" | psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 \
    -c "COPY mb_raw.$table FROM STDIN"