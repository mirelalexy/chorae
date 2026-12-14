# One-off image that for importing a trimmed MusicBrainz index into mbdb.
# Built from the same Postgres version as mbdb, so the bundled PostgreSQL tools match.
FROM postgres:18

RUN apt-get update \
    && apt-get install -y --no-install-recommends lbzip2 curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Import scripts and SQL files.
COPY import.sh load-table.sh raw.sql build.sql report.sql /mbimport/

ENTRYPOINT ["bash", "/mbimport/import.sh"]