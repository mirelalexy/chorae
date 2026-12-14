import pg from "pg";
import { config } from "../config";
import { toRecording, type LocalRow } from "./local-row";
import { splitArtistsRaw, stripTitleNoise } from "./normalize";
import type { TrackRequest } from "./score";
import type { Recording } from "./types";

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

// Return likely candidates for pickBest to choose from.
// Return null when the local index is unavailable, and [] when it has no close matches.
export async function searchLocal(request: TrackRequest): Promise<Recording[] | null> {
    if (!pool || Date.now() < downUntil) return null;

    const title = stripTitleNoise(request.title);
    const artist = request.artist.trim();
    const mainArtist = splitArtistsRaw(artist)[0] ?? artist;

    try {
        const result = await pool.query<LocalRow>(SEARCH, [mainArtist, artist, title]);
        return result.rows.map(toRecording);
    } catch (err) {
        console.warn(
            `MusicBrainz index unavailable, using the public API for a minute: ${(err as Error).message}`,
        );

        downUntil = Date.now() + RETRY_AFTER_MS;
        return null;
    }
}