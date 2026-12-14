import { MusicBrainzError } from "./errors";
import { normalize } from "./normalize";
import { requestedVersions } from "./query";
import { toSongResults, type SongResult } from "./results";
import type { Recording } from "./types";

// Search query parsing and result selection. Can be tested alone, it does not depend 
// on db or API code.

// One interpretation of a search: an artist name and an optional title.
export type SongSplit = {
    artist: string;
    title: string; // empty when every word names the artist
    artistPrefix: boolean;
};

// Avoid short prefixes that would match too many artists (e.g. "the").
const MIN_PREFIX = 4;

// Maximum number of words considered in a search.
const MAX_WORDS = 8;

// Generate possible artist/title combinations: artist then title, title then
// artist, or artist alone.
// Version terms (e.g. "live") are removed since toSongResults handles 
// version filtering.
export function songSplits(query: string): SongSplit[] {
    let text = normalize(query);

    for (const version of requestedVersions(query)) {
        text = text.replace(new RegExp(`\\b${version}\\b`, "g"), " ");
    }

    const words = text.split(" ").filter(Boolean).slice(0, MAX_WORDS);
    if (words.length === 0) return [];

    const split = (artistWords: string[], titleWords: string[]): SongSplit => {
        const artist = artistWords.join(" ");
        return { 
            artist, 
            title: titleWords.join(" "), 
            artistPrefix: artist.length >= MIN_PREFIX,
        };
    };

    const splits: SongSplit[] = [];
    
    for (let k = 1; k < words.length; k++) {
        splits.push(split(words.slice(0, k), words.slice(k)));  // artist, then title
        splits.push(split(words.slice(k), words.slice(0, k)));  // title, then artist
    }

    // Also search by artist alone (even when still typing).
    splits.push(split(words, []));

    return splits;
}

// What the local index found for a search.
export type LocalSongSearch = {
    byTitle: Recording[];   // title and artist both match, best first
    byArtist: Recording[];  // the whole search is an artist's name: their songs
};

// Sources used to search for recordings.
export type SongSources = {
    local: (query: string) => Promise<LocalSongSearch | null>; // null when the index is unavailable
    public: (query: string, limit: number) => Promise<SongResult[]>;
};

// Prefer local title matches and use the public API when none are found.
// Fall back to artist results if the API is unavailable or returns nothing.
export async function searchSongsWith(
    query: string, 
    limit: number, 
    sources: SongSources
): Promise<SongResult[]> {
    const local = await sources.local(query);

    if (!local) {
        return sources.public(query, limit);
    }

    // Songs found by title come first, while the artist's other songs fill the rest.
    const byTitle = toSongResults(local.byTitle, query);
    const byArtist = toSongResults(local.byArtist, query);

    if (byTitle.length > 0) {
        return [...byTitle, ...byArtist].slice(0, limit);
    }

    const artistResults = byArtist.slice(0, limit);

    try {
        const found = await sources.public(query, limit);
        return found.length > 0 ? found : artistResults;
    } catch (err) {
        if (err instanceof MusicBrainzError && artistResults.length > 0) {
            return artistResults;
        }

        throw err;
    }
}