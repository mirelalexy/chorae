import { pool } from "../db/pool";
import { MusicBrainzError } from "../musicbrainz/client";
import { RaeError, writeDraft } from "../rae/client";
import { draftSchema, jobInputSchema } from "../rae/schemas";
import { leftOutSeeds, markSeeds } from "../rae/seeds";
import { finalTitle } from "../rae/title";
import { assemble } from "./assemble";
import { findSong } from "./find-song";
import { matchDraft } from "./match-draft";
import { MixtapeGoneError, saveMixtape, saveVersion } from "./save";

// Run generation jobs, one at a time: draft, match on MusicBrainz, then save.
const IDLE_WAIT_MS = 2000;

// When MusicBrainz is still busy, wait this many minutes and go again.
// After the last one, the job fails.
const AUTO_RETRY_MINUTES = [1, 3, 10];

type Job = { 
    id: string;
    user_id: string;
    input: unknown;
    draft: unknown;
    auto_retries: number;
};

class JobError extends Error {}

// Retrieve the next job waiting to be processed and change its status from queued to drafting.
// Prevent two workers from claiming the same job (FOR UPDATE SKIP LOCKED).
async function claimNextJob(): Promise<Job | null> {
    const result = await pool.query<Job>(
        `UPDATE generation_jobs
        SET status = 'drafting', error = NULL, run_after = NULL, updated_at = now()
        WHERE id = (
            SELECT id FROM generation_jobs
            WHERE status = 'queued'
                AND (run_after IS NULL OR run_after <= now())
            ORDER BY created_at
            FOR UPDATE SKIP LOCKED
            LIMIT 1
        )
        RETURNING id, user_id, input, draft, auto_retries`,
    );

    return result.rows[0] ?? null;
}

type JobFields = Partial<{
    status: "matching" | "saving" | "done" | "failed";
    tracks_total: number;
    tracks_matched: number;
    draft: string;
    result_version_id: string;
    error: string;
}>;

async function update(jobId: string, fields: JobFields) {
    const names = Object.keys(fields);
    const sets = names.map((name, i) => `${name} = $${i + 2}`).join(", ");
    await pool.query(
        `UPDATE generation_jobs
         SET ${sets}, updated_at = now() WHERE id = $1`,
         [jobId, ...Object.values(fields)]
    );
}

async function runJob(job: Job) {
    const request = jobInputSchema.parse(job.input);

    // A job that failed or was interrupted after drafting already has a draft to work with.
    let draft;
    if (job.draft) {
        console.log(`Job ${job.id}: using the saved draft.`);
        draft = draftSchema.parse(job.draft);
    } else {
        console.log(`Job ${job.id}: asking Rae for a draft.`);
        draft = await writeDraft(request);
        await update(job.id, { draft: JSON.stringify(draft) });
    }

    // Mark the songs the user asked for, since Rae can forget to.
    draft = markSeeds(draft, request.seeds);
    const leftOut = leftOutSeeds(draft, request.seeds);
    
    if (leftOut.length > 0) {
        console.warn(`Job ${job.id}: Rae left out ${leftOut.length} song(s) they asked for.`);
    }

    const total = draft.sides.reduce((sum, s) => sum + s.tracks.length, 0);
    await update(job.id, {
        status: "matching", 
        tracks_total: total, 
        tracks_matched: 0,
    });

    const matches = await matchDraft(draft, (checked) => update(job.id, { tracks_matched: checked }), findSong);
    await update(job.id, { status: "saving" });

    const assembled = assemble(draft, matches, request.personal?.avoid);
    if (assembled.sides.length === 0) {
        throw new JobError("None of the songs could be found on MusicBrainz.");
    }

    if (assembled.dropped.length > 0) {
        console.warn(`Job ${job.id}: dropped ${assembled.dropped.length} track(s) with no backup left.`);
    }

    const title = finalTitle(draft.title, request);
    const { versionId } = request.revision
        ? await saveVersion({ 
            mixtapeId: request.revision.mixtapeId,
            basedOnVersionId: request.revision.basedOnVersionId ?? null,
            feedback: request.revision.feedback, 
            request, 
            draft, 
            assembled })
        : await saveMixtape({ 
            userId: job.user_id, 
            request, 
            draft: { ...draft, title }, 
            assembled });

    await update(job.id, { status: "done", result_version_id: versionId });
}

function messageFor(err: unknown): string {
    if (err instanceof JobError || err instanceof MixtapeGoneError) return err.message;
    if (err instanceof RaeError) return "Rae couldn't finish this one. Try again later.";
    if (err instanceof MusicBrainzError) return "MusicBrainz is busy right now. Try again in a few minutes.";
    return "Something went wrong on our side.";
}

// Runs the next queued job, if there is one. Returns false when there is nothing else to do.
export async function runNextJob(): Promise<boolean> {
    const job = await claimNextJob();
    if (!job) return false;

    try {
        await runJob(job);
    } catch (err) {
        const wait = AUTO_RETRY_MINUTES[job.auto_retries];

        if (err instanceof MusicBrainzError && wait !== undefined) {
            console.warn(`Job ${job.id}: MusicBrainz is busy, trying again in ${wait} min.`);

            await pool.query(
                `UPDATE generation_jobs
                SET status = 'queued', auto_retries = auto_retries + 1,
                    run_after = now() + make_interval(mins => $2),
                    error = 'MusicBrainz is busy, so Rae is waiting a moment before trying again.',
                    updated_at = now()
                WHERE id = $1`,
                [job.id, wait]
            );
            
            return true;
        }

        console.error(`Job ${job.id} failed: `, err);
        await update(job.id, { status: "failed", error: messageFor(err) });
    }

    return true;
}

// If a server restarts, jobs that were running will never finish on their own.
// A job that already has its draft is simply queued again, so it costs nothing to carry on.
// One that does not is marked as failed, so a new Rae call is due.
async function recoverInterruptedJobs() {
    const resumed = await pool.query(
        `UPDATE generation_jobs
         SET status = 'queued', updated_at = now()
         WHERE status IN ('drafting', 'matching', 'saving') AND draft IS NOT NULL`
    );

    const failed = await pool.query(
        `UPDATE generation_jobs
         SET status = 'failed', error = 'Interrupted. Try again.', updated_at = now()
         WHERE status IN ('drafting', 'matching', 'saving')`,
    );

    if (resumed.rowCount) console.warn(`Queued ${resumed.rowCount} interrupted job(s) again.`);
    if (failed.rowCount) console.warn(`Marked ${failed.rowCount} interrupted job(s) as failed.`);
}

export async function startWorker() {
    await recoverInterruptedJobs();
    console.log("Worker started.");

    while (true) {
        try {
            const didWork = await runNextJob();
            if (!didWork) {
                await new Promise((resolve) => setTimeout(resolve, IDLE_WAIT_MS));
            }
        } catch (err) {
            console.error("Worker error: ", err);
            await new Promise((resolve) => setTimeout(resolve, IDLE_WAIT_MS));
        }
    }
}