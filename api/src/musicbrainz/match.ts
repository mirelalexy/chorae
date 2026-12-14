import { mbGet } from "./client";
import { splitArtistsRaw, stripTitleNoise } from "./normalize";
import { creditText, pickBest, type TrackRequest } from "./score";
import { recordingSearchSchema, type MatchedTrack, type Recording } from "./types";
import { selectRelease } from "./release";
import { escapeQuery } from "./query";
import { matchCandidates } from "./local";

// Find the MusicBrainz recording for a title and artist, or return null.
// Try the local index first (answers much faster), then fall back to the public API
// if no suitable match is found (e.g. the recording is newer than the latest import).
export async function matchTrack(request: TrackRequest): Promise<MatchedTrack | null> {
    const local = await matchCandidates(request);
    
    if (local) {
        const best = pickBest(request, local);
        if (best) return toMatchedTrack(best);
    }

    // No need to normalize (MusicBrainz's search handles case and accents on its side).
    const title = escapeQuery(stripTitleNoise(request.title));
    const artist = escapeQuery(splitArtistsRaw(request.artist)[0] ?? request.artist);

    const queries = [
        `recording:"${title}" AND artist:"${artist}"`, // This exact phrase.
        `recording:(${title}) AND artist:(${artist})`, // These words, in any order.
        `recording:"${title}"`,                        // Just by title in rare cases.
    ];

    for (const query of queries) {
        const data = recordingSearchSchema.parse(await mbGet("recording", {
            query,
            limit: "25",
        }));

        const best = pickBest(request, data.recordings);
        if (best) return toMatchedTrack(best);
    }

    return null;
}

function toMatchedTrack(recording: Recording): MatchedTrack {
    const release = selectRelease(recording);

    return {
        mbid: recording.id,
        title: recording.title,
        artist: creditText(recording),
        lengthMs: recording.length ?? null,
        isrc: recording.isrcs?.[0] ?? null,
        releaseMbid: release?.id ?? null,
        releaseGroupMbid: release?.["release-group"]?.id ?? null,
        artistMbids: recording["artist-credit"].map((credit) => credit.artist.id),
    };
}