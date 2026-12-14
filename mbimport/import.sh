#!/usr/bin/env bash
# Import a trimmed MusicBrainz database into mbdb (schema "mb").
#
# Run: docker compose --profile mbimport run --rm mb-import.
#
# Environment variables:
#   KEEP_ALL=1    Keep every recording, not only those on an official release.
#   KEEP_DUMP=1   Keep the downloaded dump after import (by default, delete it).
#   FORCE=1       Replace the current index even if the new one is much smaller.
#   MWM / WM      Postgres maintenance_work_mem / work_mem (512MB / 128MB).
#   MB_DUMP_URL   Where the dumps live (defaults to MetaBrainz full exports).

set -Eeuo pipefail

: "${DATABASE_URL:?DATABASE_URL must be set}"

BASE="${MB_DUMP_URL:-https://data.metabrainz.org/pub/musicbrainz/data/fullexport}"
DATA="${DATA_DIR:-/data}"
HERE="$(cd "$(dirname "$0")" && pwd)"

# lbzip2 unpacks on every CPU core (plain bzip2 works too, just slower).
UNZIP="$(command -v lbzip2 >/dev/null && echo lbzip2 || echo bzip2)"

KEEP_ALL="$([ "${KEEP_ALL:-0}" = 1 ] && echo true || echo false)"
FORCE="$([ "${FORCE:-0}" = 1 ] && echo true || echo false)"

TABLES=(
    recording artist_credit artist_credit_name artist track medium release
    release_group release_group_secondary_type_join release_country
    release_unknown_country isrc recording_gid_redirect
)

started=$SECONDS

step() { 
    printf '\n== %s (%dm in)\n' "$1" $(( (SECONDS - started) / 60 ));
}

db() { 
    PGOPTIONS="-c client_min_messages=warning" \
        psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; 
}

# Remove incomplete staging data without replacing the active index.
cleanup_on_failure() {
    echo "Import stopped. Removing the half-built tables..." >&2
    db -c "DROP SCHEMA IF EXISTS mb_raw CASCADE; DROP SCHEMA IF EXISTS mb_new CASCADE" || true
}

trap cleanup_on_failure ERR

step "Finding the latest dump"
latest="$(curl -fsS "$BASE/LATEST" | tr -d '[:space:]')"
echo "Latest dump: $latest"

archive="$DATA/mbdump-$latest.tar.bz2"
mkdir -p "$DATA"

if [ ! -f "$archive" ]; then
    step "Downloading mbdump.tar.bz2 (several GB; resumes if interrupted)"
    curl -fL --retry 5 -C - -o "$archive.part" "$BASE/$latest/mbdump.tar.bz2"
    mv "$archive.part" "$archive"
fi

echo "Dump size: $(du -h "$archive" | cut -f1)"

step "Checking the download"
if sums="$(curl -fsS "$BASE/$latest/SHA256SUMS" 2>/dev/null)"; then
    expected="$(echo "$sums" | grep ' \*\?mbdump.tar.bz2$' | cut -d' ' -f1)"
    actual="$(sha256sum "$archive" | cut -d' ' -f1)"
elif sums="$(curl -fsS "$BASE/$latest/MD5SUMS" 2>/dev/null)"; then
    expected="$(echo "$sums" | grep ' \*\?mbdump.tar.bz2$' | cut -d' ' -f1)"
    actual="$(md5sum "$archive" | cut -d' ' -f1)"
else
    echo "No checksum file found, so the download can't be verified." >&2
    exit 1
fi

if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
    echo "The download doesn't match its checksum. Delete $(basename "$archive") from mbimport/data and run again." >&2
    exit 1
fi

echo "Checksum matches."

step "Loading the tables Chorae needs (one pass over the dump)"
db -f "$HERE/raw.sql"

members=()
for t in "${TABLES[@]}"; do 
    members+=("mbdump/$t")
done

tar --use-compress-program="$UNZIP" -xf "$archive" \
    --to-command="bash $HERE/load-table.sh" "${members[@]}"

step "Building the index"
db -v keep_all="$KEEP_ALL" -v force="$FORCE" -v dump="$latest" \
   -v mwm="${MWM:-512MB}" -v wm="${WM:-128MB}" -f "$HERE/build.sql"

step "Sizes"
db -f "$HERE/report.sql"

step "Cleaning up"
db -c "DROP SCHEMA mb_raw CASCADE"

if [ "${KEEP_DUMP:-0}" != 1 ]; then
    rm -f "$archive"
    echo "Deleted the downloaded dump."
fi

trap - ERR
step "Done"