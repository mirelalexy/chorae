import assert from "node:assert/strict";
import { test } from "node:test";
import { toRecording, type LocalRow } from "./local-row";
import { selectRelease } from "./release";
import { creditText, pickBest, scoreRecording } from "./score";

function row(overrides: Partial<LocalRow> = {}): LocalRow {
    return {
        gid: "rec-1",
        title: "Impose",
        comment: null,
        length_ms: 213000,
        isrc: "USUM72200001",
        release_gid: "rel-1",
        release_group_gid: "rg-1",
        release_bonus: 0.1,
        first_release_date: "2025-09-10",
        artist_gids: ["artist-1"],
        artist_names: ["Bad Omens"],
        credited_names: ["Bad Omens"],
        join_phrases: [""],
        ...overrides,
    };
}

const request = { 
    title: "Impose", 
    artist: "Bad Omens",
};

test("a local row reads like a recording from the public API", () => {
    const recording = toRecording(row());

    assert.equal(recording.id, "rec-1");
    assert.equal(recording.length, 213000);
    assert.deepEqual(recording.isrcs, ["USUM72200001"]);
    assert.equal(recording["first-release-date"], "2025-09-10");
    assert.equal(selectRelease(recording)?.id, "rel-1");
    assert.equal(selectRelease(recording)?.["release-group"]?.id, "rg-1");
});

test("preserves the release bonus calculated during import", () => {
    // The same recording, title, and artist (only the bonus differs).
    const base = scoreRecording(request, toRecording(row({ release_bonus: 0 }))).score;
    
    const bonus = (value: number) =>
        scoreRecording(request, toRecording(row({ release_bonus: value }))).score - base;

    assert.ok(Math.abs(bonus(Math.fround(0.1)) - 0.1) < 1e-9);
    assert.ok(Math.abs(bonus(Math.fround(0.05)) - 0.05) < 1e-9);
});

test("collaborations keep every artist and how they're joined", () => {
    const recording = toRecording(row({
        artist_gids: ["a-1", "a-2"],
        artist_names: ["Bad Omens", "Poppy"],
        credited_names: ["Bad Omens", "Poppy"],
        join_phrases: [" & ", ""],
    }));

    assert.equal(creditText(recording), "Bad Omens & Poppy");
    assert.deepEqual(
        recording["artist-credit"].map((credit) => credit.artist.id), 
        ["a-1", "a-2"],
    );
    assert.ok(pickBest({ title: "Impose", artist: "Bad Omens" }, [recording]));
});

test("prefers the original album over a later compilation copy", () => {
    const original = toRecording(row({ 
        gid: "original", 
        release_bonus: 0.1, 
        first_release_date: "1990",
    }));

    const copy = toRecording(row({ 
        gid: "copy", 
        release_bonus: 0, 
        first_release_date: "2013",
    }));

    assert.equal(pickBest(request, [copy, original])?.id, "original");
});

test("a recording with no release has no cover to offer", () => {
    const recording = toRecording(row({ 
        release_gid: null, 
        release_group_gid: null, 
        release_bonus: 0,
    }));

    assert.equal(selectRelease(recording), undefined);
});