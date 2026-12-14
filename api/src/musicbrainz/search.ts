import { mbGet } from "./client";
import { searchSongsLocal } from "./local";
import { escapeQuery, OFFICIAL, requestedVersions, songQuery } from "./query";
import { type AlbumResult, newestAlbumsFirst, SongResult, toAlbumResults, toSongResults } from "./results";
import { searchSongsWith } from "./song-search";
import { artistSearchSchema, recordingSearchSchema, releaseGroupListSchema } from "./types";

export type ArtistResult = {
    mbid: string;
    name: string;
    disambiguation: string | null;
    country: string | null;
};

// Search artists for the taste profile.
export async function searchArtists(query: string, limit = 10): Promise<ArtistResult[]> {
    const data = artistSearchSchema.parse(
        await mbGet("artist", { 
            query: escapeQuery(query), 
            limit: String(limit) 
        }),
    );

    return data.artists.map((a) => ({
        mbid: a.id,
        name: a.name,
        disambiguation: a.disambiguation || null,
        country: a.country ?? null,
    }));
}

// Search albums and EPs by title.
export async function searchAlbums(query: string, limit = 15): Promise<AlbumResult[]> {
    const data = releaseGroupListSchema.parse(
        await mbGet("release-group", {
            query: `${escapeQuery(query)} AND (primarytype:album OR primarytype:ep) AND ${OFFICIAL}`,
            limit: String(Math.min(Math.max(limit, 1), 100)),
        }),
    );

    return toAlbumResults(data["release-groups"]);
}

// An artist's albums and EPs, newest first: suggestions after picking artists.
export async function albumsByArtist(artistMbid: string): Promise<AlbumResult[]> {
    const data = releaseGroupListSchema.parse(
        await mbGet("release-group", {
            artist: artistMbid,
            type: "album|ep",
            // Only release groups with an official release, as the MusicBrainz website shows by default.
            "release-group-status": "website-default",
            inc: "artist-credits",
            limit: "100",
        }),
    );
    
    return newestAlbumsFirst(toAlbumResults(data["release-groups"]));
}

// Search songs by title, artist, or both (e.g. "vampire olivia").
// Try the local index first, then fall back to the public API when needed.
export async function searchSongs(query: string, limit = 10): Promise<SongResult[]> {
    return searchSongsWith(query, limit, {
        local: searchSongsLocal,
        public: searchSongsPublic,
    });
}

// Retry when the MusicBrainz API fails.
const SEARCH_ATTEMPTS = 2;

async function searchSongsPublic(query: string, limit: number): Promise<SongResult[]> {
    const hasVersion = requestedVersions(query).length > 0;

    const data = recordingSearchSchema.parse(
        await mbGet(
            "recording", 
            {
                query: songQuery(query),
                // Fetch extra for version searches since filtering and deduplication may remove recordings.
                limit: hasVersion ? "100" : "40",
            },
            SEARCH_ATTEMPTS,
        ),
    );

    return toSongResults(data.recordings, query).slice(0, limit);
}