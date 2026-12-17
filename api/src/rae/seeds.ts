import { normalize, splitArtists } from "../musicbrainz/normalize";
import type { Draft } from "./schemas";

// The songs the user asked for (seeds).
// Rae marks them with is_seed, but she can miss one, so the code marks them too.

type Song = { 
    title: string; 
    artist: string;
};

// Same title, and at least one artist in common, so "Niall Horan" can match "Niall Horan feat. Lizzy McAlpine".
export function isSameSong(a: Song, b: Song): boolean {
    if (normalize(a.title) !== normalize(b.title)) return false;

    const artists = new Set(splitArtists(a.artist));
    return splitArtists(b.artist).some((name) => artists.has(name));
}

// Mark every track the user asked for as a seed. Keep the ones Rae marked herself too.
export function markSeeds(draft: Draft, seeds: Song[]): Draft {
    return {
        ...draft,
        sides: draft.sides.map((side) => ({
            ...side,
            tracks: side.tracks.map((t) => ({
                ...t,
                is_seed: t.is_seed || seeds.some((seed) => isSameSong(t, seed)),
            })),
        })),
    };
}

// Songs they asked for that Rae left out of the tracks (a backup does not count).
export function leftOutSeeds(draft: Draft, seeds: Song[]): Song[] {
    const tracks = draft.sides.flatMap((s) => s.tracks);
    return seeds.filter((seed) => !tracks.some((t) => isSameSong(t, seed)));
}