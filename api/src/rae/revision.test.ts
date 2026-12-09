import assert from "node:assert/strict";
import { test } from "node:test";
import { draftMessage, revisionSection } from "./prompt";
import type { Revision } from "./schemas";

const revision: Revision = {
    mixtapeId: "m1",
    feedback: "More energy in the middle, and no more Muse.",
    feedbackHistory: [],
    previous: {
        title: "rainy walk",
        versionNumber: 2,
        summary: "Grey streets, warm headphones.",
        intro: "It starts slow.",
        sides: [
            {
                title: "the long way",
                moodLine: "quiet and wet",
                tracks: [
                    { title: "Impose", artist: "Bad Omens", note: "Opens it.", isSeed: true },
                    { title: "Psycho", artist: "Muse", note: "Then this.", isSeed: false },
                ],
            },
        ],
    },
};

const request = { prompt: "rainy walk home", answers: [], minutes: 60, seeds: [{ title: "Impose", artist: "Bad Omens" }], story: false, title: "rainy walk" };

test("the previous tape is laid out side by side, with Rae's notes and their own picks marked", () => {
    const text = revisionSection(revision);
    assert.match(text, /version\s+2/);
    assert.match(text, /Side A, "the long way" \(quiet and wet\)/);
    assert.match(text, /1\. Impose by Bad Omens \(they asked for this one\)\s+Your note: Opens it\./);
    assert.match(text, /2\. Psycho by Muse\s+Your note: Then this\./);
});

test("their feedback stays inside request tags", () => {
    const text = revisionSection(revision);
    assert.match(text, /<request>\s+More energy in the middle, and no more Muse\.\s+<\/request>/);
});

test("a new version asks for one, keeps the title, and a new tape doesn't mention versions", () => {
    const version = draftMessage({ ...request, revision });
    assert.match(version, /^Make a new version of their mixtape\./);
    assert.match(version, /Use exactly that title/);
    assert.match(version, /rainy walk/);
    const fresh = draftMessage(request);
    assert.match(fresh, /^Make the mixtape\./);
    assert.doesNotMatch(fresh, /new version/);
});

test("feedback from previous takes reaches Rae, oldest first", () => {
    const text = revisionSection({
        ...revision,
        feedbackHistory: [
            { versionNumber: 2, feedback: "Less Muse." },
            { versionNumber: 3, feedback: "Calmer ending." },
        ],
    });
    assert.match(text, /- For take 2: Less Muse\.\s+- For take 3: Calmer ending\./);
    assert.match(text, /What they want changed now:/);
});

test("a first change has no previous feedback to show", () => {
    assert.doesNotMatch(revisionSection(revision), /on the way to this take/);
});