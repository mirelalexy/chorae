import assert from "node:assert/strict";
import { test } from "node:test";
import { MusicBrainzError } from "./errors";
import type { SongResult } from "./results";
import { searchSongsWith, songSplits, type LocalSongSearch, type SongSources } from "./song-search";
import type { Recording } from "./types";

// Query interpretation.

test("a song search is tried as artist then title, title then artist, and artist alone", () => {
    assert.deepEqual(songSplits("vampire olivia rodrigo"), [
        { artist: "vampire", title: "olivia rodrigo", artistPrefix: true },
        { artist: "olivia rodrigo", title: "vampire", artistPrefix: true },
        { artist: "vampire olivia", title: "rodrigo", artistPrefix: true },
        { artist: "rodrigo", title: "vampire olivia", artistPrefix: true },
        { artist: "vampire olivia rodrigo", title: "", artistPrefix: true },
    ]);
});

test("short artist parts must match a whole name", () => {
    const splits = songSplits("the night");

    assert.deepEqual(
        splits.find((s) => s.artist === "the"), 
        { artist: "the", title: "night", artistPrefix: false },
    );
});

test("version words are left for the results filter", () => {
    assert.deepEqual(songSplits("impose live"), [
        { artist: "impose", title: "", artistPrefix: true },
    ]);
});

test("normalizes accents, apostrophes and & in artist names", () => {
    assert.ok(
        songSplits("Sinéad O'Connor & Co").some(
            (s) => s.artist === "sinead oconnor and co"
        ),
    );
});

// Search sources.

function recording(id: string, title: string, artist: string, disambiguation?: string): Recording {
    return {
        id,
        title,
        disambiguation,
        "artist-credit": [
            {
                name: artist,
                joinphrase: "",
                artist: { id: `${id}-artist`, name: artist },
            },
        ],
        releases: [],
    };
}

const publicSong: SongResult = {
    mbid: "public",
    title: "vampire",
    artist: "Olivia Rodrigo",
    year: "2023",
    coverUrl: null,
};

// Track public API calls and simulate its response.
function sources(
    local: LocalSongSearch | null, 
    publicAnswer: SongResult[] | Error = [publicSong]
) {
    const calls = { public: 0 };

    const fake: SongSources = {
        local: async () => local,
        public: async () => {
            calls.public++;

            if (publicAnswer instanceof Error) throw publicAnswer;

            return publicAnswer;
        },
    };

    return { fake, calls };
}

const ids = (songs: SongResult[]) => songs.map((s) => s.mbid);

// Local search priority and public API fallback.

test("returns local title matches without calling the public API", async () => {
    const { fake, calls } = sources({
        byTitle: [recording("vampire", "vampire", "Olivia Rodrigo")],
        byArtist: [recording("other", "drivers license", "Olivia Rodrigo")],
    });

    assert.deepEqual(
        ids(await searchSongsWith("vampire olivia", 10, fake)),
        ["vampire", "other"],
    );

    assert.equal(calls.public, 0);
});

test("a title alone goes to the public API", async () => {
    const { fake, calls } = sources({ byTitle: [], byArtist: [] });

    assert.deepEqual(ids(await searchSongsWith("vampire", 10, fake)), ["public"]);
    assert.equal(calls.public, 1);
});

test("uses the public API when all local title matches are filtered out", async () => {
    // A search without "live" where the index only found a live recording.
    const { fake, calls } = sources({
        byTitle: [recording("live", "Impose", "Bad Omens", "live")],
        byArtist: [recording("song", "Dying to Love", "Bad Omens")],
    });

    await searchSongsWith("impose bad omens", 10, fake);

    assert.equal(calls.public, 1);
});

test("uses artist results when the public API returns no matches", async () => {
    const { fake } = sources(
        { byTitle: [], byArtist: [recording("song", "Impose", "Bad Omens")] },
        new MusicBrainzError("busy"),
    );

    assert.deepEqual(ids(await searchSongsWith("bad omens", 10, fake)), ["song"]);
});

test("when the public API fails and the index found nothing, the error reaches the app", async () => {
    const { fake } = sources(
        { byTitle: [], byArtist: [] }, 
        new MusicBrainzError("busy"),
    );

    await assert.rejects(searchSongsWith("vampire", 10, fake), MusicBrainzError);
});

test("without the index, the public API answers alone", async () => {
    const { fake, calls } = sources(null);

    assert.deepEqual(ids(await searchSongsWith("vampire olivia", 10, fake)), ["public"]);
    assert.equal(calls.public, 1);
});

test("the public API's empty answer falls back to the artist's songs", async () => {
    const { fake } = sources(
        { byTitle: [], byArtist: [recording("song", "Impose", "Bad Omens")] },
        [],
    );

    assert.deepEqual(ids(await searchSongsWith("bad omens", 10, fake)), ["song"]);
});