import type { JobStatus } from "@/api/mixtapes";

// The three steps Rae takes to create a tape/take, in order. 
// Shown on the mixing screen and on Home.
export const STAGES = [
    "Writing the tracklist", 
    "Finding the songs", 
    "Putting it together"
] as const;

// Which stage a job is on: 0 to 2 while working, 3 once it's over.
// A job waiting on MusicBrainz already has a written tracklist, so it needs to find the songs.
export function stageOf(status: JobStatus | undefined, waiting = false): number {
    if (waiting) return 1;
    
    return {
        queued: 0,
        drafting: 0,
        matching: 1,
        saving: 2,
        done: 3,
        failed: 3,
    }[status ?? "queued"];
}

// How long to wait before asking about a job again.
// While waiting for MusicBrainz, nothing changes, so ask again just before it retries.
export function nextCheckIn(retryAt: string | null | undefined, normalMs: number): number {
    if (!retryAt) return normalMs;

    const untilDue = new Date(retryAt).getTime() - Date.now() + 1500;
    return Math.min(Math.max(untilDue, normalMs), 60000);
}