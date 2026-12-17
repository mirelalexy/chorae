import { z } from "zod";
import { normalize } from "../musicbrainz/normalize";
import { personalSchema } from "./personal";
import { leftOutSeeds } from "./seeds";

// Defines the shapes Rae answers in.
// The SDK turns these schemas into a JSON schema the model must follow,
// then checks again with Zod. Descriptions provide additional instructions.

// Seed songs don't count toward the artist limit.
export const MAX_TRACKS_PER_ARTIST = 3;

// The questions Rae asks before creating a mixtape.
export const questionsSchema = z.object({
    questions: 
        z.array(
            z.object({
                text: z.string().min(1).max(200).describe("One short question, in Rae's voice."),
                suggestions:
                    z.array(z.string().min(1).max(60))
                     .max(4)
                     .describe("Up to four short answers to tap. Empty when the question needs the person's own words."),
            }),
        )
        .min(2)
        .max(4),
});
export type Questions = z.infer<typeof questionsSchema>;

// What the user asks for.
// Allow prompts up to 2000 characters, 30 seed songs, and mixtapes up to 10 hours.
export const draftRequestSchema = z.object({
    prompt: z.string().trim().min(1).max(2000),
    answers:
        z.array(
            z.object({
                question: z.string(),
                answer: z.string(),
            }),
        )
        .max(4),
    minutes: z.number().int().min(15).max(600),
    seeds:
        z.array(
            z.object({
                title: z.string(),
                artist: z.string(),
            }),
        )
        .max(30),
    story: z.boolean(),
    title: z.string().trim().max(80).optional(),
});
export type DraftRequest = z.infer<typeof draftRequestSchema>;

// What the user wants to change about a tape, and the tape as it was when they asked.
export const MAX_FEEDBACK = 1000;

const previousTrack = z.object({
    title: z.string(),
    artist: z.string(),
    note: z.string(),
    isSeed: z.boolean(),
});

export const previousTapeSchema = z.object({
    title: z.string(),
    versionNumber: z.number(),
    summary: z.string().nullable(),
    intro: z.string(),
    sides: z.array(z.object({
        title: z.string(),
        moodLine: z.string(),
        tracks: z.array(previousTrack),
    })),
});
export type PreviousTape = z.infer<typeof previousTapeSchema>

export const revisionSchema = z.object({
    mixtapeId: z.string(),
    feedback: z.string(),
    previous: previousTapeSchema,
    basedOnVersionId: z.string().optional(), // its parent take
    // Feedback from this take and the ones before it, oldest first.
    feedbackHistory: z.array(
        z.object({ 
            versionNumber: z.number(), 
            feedback: z.string(),
        }),
    ).default([]),
});
export type Revision = z.infer<typeof revisionSchema>;

// Remember the request and Rae's context at creation, so retries use the same preferences. 
// Older jobs may not have it.
export const jobInputSchema = draftRequestSchema.extend({ 
    personal: personalSchema.optional(),
    revision: revisionSchema.optional(),
});
export type JobInput = z.infer<typeof jobInputSchema>;

// What a single track in Rae's mixtape must have.
const track = z.object({
    title: z.string().min(1).max(200).describe("The song title, as released."),
    artist: z.string().min(1).max(200).describe("The main artist, as credited."),
    note: z.string().min(1).max(500).describe("Why this song belongs at this point of the tape: what it does to the moment. Not about the artist or the singer."),
    is_seed: z.boolean().describe("True if the person asked for this song."),
});
export type DraftTrack = z.infer<typeof track>;

// In case Rae cannot find a track, it will be replaced with a backup.
const backup = track.omit({ is_seed: true });

// A side is a section of a mixtape.
const side = z.object({
    title: z.string().min(1).max(60).describe("The side's own name, like 'The save room'. Never starts with 'Side A' or a number."),
    mood_line: z.string().min(1).max(120).describe("One line under the side title."),
    tracks: z.array(track).min(1),
    backups:
        z.array(backup)
         .min(1)
         .max(5)
         .describe("Spare tracks that fit this side, used if a track can't be found."),
});

// The mixtape. For longer mixtapes, 6 sides should be enough, while for smaller ones 2-4.
export const draftSchema = z.object({
    title: z.string().min(1).max(80),
    summary: z.string().min(1).max(160).describe("One or two short sentences that sum the tape up, shown under its title."),
    intro: z.string().min(1).max(800).describe("Rae's opening note for how the whole mixtape feels and the scenario, if in story mode. Do not do a side-by-side tour. In story mode, set up the premise without giving away the ending."),
    sides: z.array(side).min(1).max(6),
});
export type Draft = z.infer<typeof draftSchema>;

// Rules that cannot be checked with Zod.
export function draftProblems(
    draft: Draft,
    seeds: {
        title: string;
        artist: string;
    }[] = [],
): string[] {
    const problems: string[] = [];

    // Every song the user asked for should be on the tape.
    for (const seed of leftOutSeeds(draft, seeds)) {
        problems.push(`${seed.title} by ${seed.artist} was asked for but is not on the tape.`);
    }

    const all = draft.sides.flatMap((s) => [...s.tracks, ...s.backups]);

    // A song should not appear twice, even if included in backups.
    const seen = new Set<string>();

    for (const t of all) {
        const key = `${normalize(t.title)}|${normalize(t.artist)}`;

        if (seen.has(key)) {
            problems.push(`${t.title} by ${t.artist} appears twice.`);
        }

        seen.add(key);
    }

    // Limit how many songs come from an artist, not counting seeds.
    const tracksPerArtist = new Map<string, number>();
    const totalTracks = draft.sides.flatMap((s) => s.tracks);

    for (const t of totalTracks) {
        if (t.is_seed) continue;

        const artistName = normalize(t.artist);
        tracksPerArtist.set(artistName, (tracksPerArtist.get(artistName) ?? 0) + 1);
    }

    for (const [artist, count] of tracksPerArtist) {
        if (count > MAX_TRACKS_PER_ARTIST) {
            problems.push(`${count} tracks by ${artist}, more than ${MAX_TRACKS_PER_ARTIST}.`);
        }
    }

    return problems;
}