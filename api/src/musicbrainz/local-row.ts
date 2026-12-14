import type { Recording } from "./types";

// A recording from the local index, with its artist credit.
export type LocalRow = {
    gid: string;
    title: string;
    comment: string | null;
    length_ms: number | null;
    isrc: string | null;
    release_gid: string | null;
    release_group_gid: string | null;
    release_bonus: number;
    first_release_date: string | null;
    artist_gids: string[];
    artist_names: string[];
    credited_names: string[];
    join_phrases: string[];
};


// Turn a row into the shape the public API returns, so scoring and cover art
// work the same for both sources. 
// The index keeps one release per recording (the one selectRelease would pick).
// releaseBonus preserves the scoring bonus worked out from all its releases.
export function toRecording(row: LocalRow): Recording {
    const primaryType =
        row.release_bonus >= 0.099 ? "Album"
        : row.release_bonus >= 0.049 ? "Other"
        : null;

    return {
        id: row.gid,
        title: row.title,
        length: row.length_ms,
        disambiguation: row.comment ?? undefined,
        "first-release-date": row.first_release_date ?? undefined,
        "artist-credit": row.artist_gids.map((id, i) => ({
            name: row.credited_names[i] ?? row.artist_names[i] ?? "",
            joinphrase: row.join_phrases[i] ?? "",
            artist: { 
                id, 
                name: row.artist_names[i] ?? "",
            },
        })),
        releases: row.release_gid
            ? [{
                id: row.release_gid,
                title: "",
                "release-group": row.release_group_gid
                    ? { 
                        id: row.release_group_gid, 
                        "primary-type": primaryType, 
                        "secondary-types": [],
                    }
                    : undefined,
            }]
            : [],
        isrcs: row.isrc ? [row.isrc] : undefined,
    };
}
