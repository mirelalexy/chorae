import pg from "pg";
import { config } from "../config";
import { toRecording, type LocalRow } from "./local-row";
import { splitArtistsRaw, stripTitleNoise } from "./normalize";
import type { TrackRequest } from "./score";
import type { Recording } from "./types";
import { songSplits, type LocalSongSearch } from "./song-search";

// Search the local MusicBrainz index in mbdb.
// Fast matching, but optional: if the index is unavailable, matching falls back 
// to the public API.
const pool = config.MUSICBRAINZ_DATABASE_URL
    ? new pg.Pool({
        connectionString: config.MUSICBRAINZ_DATABASE_URL,
        max: 4,
        connectionTimeoutMillis: 2000,
        statement_timeout: 5000,  // a search should be fast, so give up if stuck
        allowExitOnIdle: true, // let scripts exit when done instead of holding
                               // the connection for 10s
    })
    : null;

// An idle connection can fail if mbdb is stopped. This should not crash the server.
pool?.on("error", (err) => {
    console.warn("MusicBrainz index connection lost:", err.message);
});

// After a failure, skip local searches for a minute instead of retrying every song.
const RETRY_AFTER_MS = 60_000;
let downUntil = 0;

// Find recordings credited to the requested artists, either as the whole credit
// ("Ariana Grande & Future") or as one of its artists ("Bad Omens" in "Bad Omens 
// & Poppy").
// Artist names use the same normalization as normalize(), ignoring: "&", "and", 
// accents, and apostrophes.
// Title similarity is checked only within those artist credits to keep searches 
// fast.
// Anything else, like a misspelled artist, is left to the public API.
const SEARCH = `
    SELECT r.gid, r.title, r.comment, r.length_ms, r.isrc, r.release_gid, 
           r.release_group_gid, r.release_bonus, r.first_release_date,
           ac.artist_gids, ac.artist_names, ac.credited_names, ac.join_phrases
    FROM mb.artist_credit ac
    JOIN mb.recording r ON r.artist_credit = ac.id
    WHERE (
        mb.name_keys(ac.credited_names || ac.artist_names) @> ARRAY[mb.name_key($1)]
        OR mb.name_key(ac.name) = mb.name_key($2)
    )
        AND similarity(mb.norm(r.title), mb.norm($3)) >= 0.3
    ORDER BY 
        similarity(mb.norm(r.title), mb.norm($3)) DESC,
        r.release_bonus DESC
    LIMIT 50
`;

// Run a search, or return null when the local index is unavailable.
async function query<T extends pg.QueryResultRow>(text: string, values: unknown[]): Promise<T[] | null> {
    if (!pool || Date.now() < downUntil) return null;

    try {
        return (await pool.query<T>(text, values)).rows;
    } catch (err) {
        // A search that ran past statement_timeout: only this one goes to the public API.
        if ((err as { code?: string }).code === "57014") {
            console.warn("MusicBrainz index search took too long, using the public API for it.");
            return null;
        }

        console.warn(
            `MusicBrainz index unavailable, using the public API for a minute: ${(err as Error).message}`,
        );

        downUntil = Date.now() + RETRY_AFTER_MS;
        return null;
    }
}

// Return likely candidates for pickBest to choose from.
// Return null when the local index is unavailable, and [] when it has nothing close.
export async function matchCandidates(request: TrackRequest): Promise<Recording[] | null> {
    const title = stripTitleNoise(request.title);
    const artist = request.artist.trim();
    const mainArtist = splitArtistsRaw(artist)[0] ?? artist;

    const rows = await query<LocalRow>(SEARCH, [mainArtist, artist, title]);

    return rows && rows.map(toRecording);
}

// Build one interpretation of a song search (see songSplits).
// Match the artist exactly, or by how their name starts.
// If a title is provided, match titles by prefix or similarity, and through
// name keys, "whats" can find "What's".
// Scores favor exact artist and title matches, followed by official releases.
function splitQuery(artist: number, title: number | null, artistPrefix: boolean): string {
    const artistKey = `mb.name_key($${artist})`;

    const exactArtist = `(mb.name_keys(ac.credited_names || ac.artist_names) @> ARRAY[${artistKey}]
                          OR mb.name_key(ac.name) = ${artistKey})`;
    const artistMatch = artistPrefix
        ? `(${exactArtist} OR mb.name_key(ac.name) LIKE ${artistKey} || '%')`
        : exactArtist;

    const artistScore = `CASE WHEN ${exactArtist} THEN 0.5 ELSE 0.3 END`;

    const columns = `
        r.gid, r.title, r.comment, r.length_ms, r.isrc,
        r.release_gid, r.release_group_gid, r.release_bonus,
        r.first_release_date, ac.artist_gids, ac.artist_names,
        ac.credited_names, ac.join_phrases
    `;

    // Artist alone: their songs. A common start ("olivia") can match thousands
    // of credits, so only the closest 20 are kept: exact names, then the shortest.
    if (title === null) {
        return `(
            SELECT 
                ${columns}, 
                0.5 + ${artistScore} + r.release_bonus AS score, 
                false AS title_matched
            FROM (
                SELECT *
                FROM mb.artist_credit ac
                WHERE ${artistMatch}
                ORDER BY ${exactArtist} DESC, length(ac.name)
                LIMIT 20
            ) ac
            JOIN mb.recording r ON r.artist_credit = ac.id
            ORDER BY score DESC
            LIMIT 100
        )`;
    }

    const titleKey = `mb.name_key(r.title)`;
    const searchTitle = `mb.name_key($${title})`;

    const titleScore = `CASE
        WHEN ${titleKey} = ${searchTitle} THEN 1
        WHEN ${titleKey} LIKE ${searchTitle} || '%' THEN 0.8
        ELSE similarity(${titleKey}, ${searchTitle})
    END`;

    return `(
        SELECT
            ${columns},
            ${titleScore} + ${artistScore} + r.release_bonus AS score,
            true AS title_matched
        FROM mb.artist_credit ac
        JOIN mb.recording r ON r.artist_credit = ac.id
        WHERE ${artistMatch}
            AND (
                ${titleKey} LIKE ${searchTitle} || '%'
                OR similarity(${titleKey}, ${searchTitle}) >= 0.4
            )
        ORDER BY score DESC
        LIMIT 100
    )`;
}

// Search the local MusicBrainz index using every interpretation of the query.
// Returns null when the index is unavailable.
export async function searchSongsLocal(text: string): Promise<LocalSongSearch | null> {
    const splits = songSplits(text);
    if (splits.length === 0) {
        return { byTitle: [], byArtist: [] };
    }

    const values: string[] = [];

    const branches = splits.map(({ artist: artistName, title, artistPrefix }) => {
        const artist = values.push(artistName);
        const titleParam = title === null ? null : values.push(title);

        return splitQuery(artist, titleParam, artistPrefix);
    });

    const rows = await query<LocalRow & { score: number; title_matched: boolean }>(
        `SELECT *
         FROM (${branches.join(" UNION ALL ")}) found
         ORDER BY score DESC, first_release_date NULLS LAST
         LIMIT 100`,
        values,
    );

    if (!rows) return null;

    return {
        byTitle: rows.filter((row) => row.title_matched).map(toRecording),
        byArtist: rows.filter((row) => !row.title_matched).map(toRecording),
    };
}