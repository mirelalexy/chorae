import assert from "node:assert/strict";
import { test } from "node:test";
import type { Draft } from "./schemas";
import { draftProblems } from "./schemas";
import { isSameSong, leftOutSeeds, markSeeds } from "./seeds";

const t = (title: string, artist: string, is_seed = false) => ({ 
    title, 
    artist, 
    note: "N", 
    is_seed,
});

const draft: Draft = {
    title: "T",
    summary: "S",
    intro: "I",
    sides: [
        { 
            title: "A", 
            mood_line: "M", 
            tracks: [
                t("Sienna", "The Marías", true), 
                t("Movie", "Tom Misch"),
            ], 
            backups: [],
        },
        { 
            title: "B", 
            mood_line: "M", 
            tracks: [
                t("About You", "The 1975"),
            ], 
            backups: [],
        },
    ],
};

const seeds = [
    { 
        title: "Sienna", 
        artist: "The Marías",
    },
    { 
        title: "About You", 
        artist: "The 1975",
    },
];

const seedTitles = (d: Draft) => d.sides.flatMap((s) => 
    s.tracks
        .filter((x) => x.is_seed)
        .map((x) => x.title));

test("marks a song the user asked for, even when Rae didn't", () => {
    assert.deepEqual(seedTitles(markSeeds(draft, seeds)), ["Sienna", "About You"]);
});

test("keeps the songs Rae marked herself", () => {
    assert.deepEqual(seedTitles(markSeeds(draft, [])), ["Sienna"]);
});

test("the same song matches across spelling, accents, and featured artists", () => {
    assert.ok(isSameSong({ title: "about you", artist: "The 1975 feat. Someone" }, { title: "About You", artist: "The 1975" }));
    assert.ok(isSameSong({ title: "Sienna", artist: "The Marias" }, { title: "Sienna", artist: "The Marías" }));
    assert.ok(!isSameSong({ title: "About You", artist: "Someone Else" }, { title: "About You", artist: "The 1975" }));
});

test("lists the songs the user asked for that Rae left out", () => {
    const asked = [...seeds, { title: "decode", artist: "Sabrina Carpenter" }];
    assert.deepEqual(leftOutSeeds(draft, asked), [{ title: "decode", artist: "Sabrina Carpenter" }]);
});

test("a song they asked for that's only a backup counts as left out", () => {
    const withBackup: Draft = { ...draft, sides: [{ ...draft.sides[0]!, backups: [{ title: "Fade", artist: "X", note: "N" }] }] };
    assert.deepEqual(leftOutSeeds(withBackup, [{ title: "Fade", artist: "X" }]), [{ title: "Fade", artist: "X" }]);
});

test("draftProblems reports a song the user asked for that's missing", () => {
    const problems = draftProblems(draft, [{ title: "decode", artist: "Sabrina Carpenter" }]);
    assert.deepEqual(problems, ["decode by Sabrina Carpenter was asked for but isn't on the tape."]);
});
