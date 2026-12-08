import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool";
import { requireUser } from "./user";
import { type DraftRequest, draftRequestSchema, jobInputSchema, MAX_FEEDBACK, type PreviousTape } from "../rae/schemas";
import { config } from "../config";
import { cleanSideTitle, finalTitle } from "../rae/title";
import { acceptUpload, deleteImage, imageUrl } from "../images/cloudinary";
import { uploadedImage } from "../images/sign";
import { loadPersonal } from "../rae/load-personal";

export const mixtapes = Router();
export const jobs = Router();

mixtapes.use(requireUser);
jobs.use(requireUser);

const idParam = z.object({ id: z.uuid() });

// The daily limit: mixtapes started in the last 24 hours. A job that failed before
// Rae wrote anything costs nothing, so it doesn't count. Retries reuse their jobs.
async function mixtapesToday(userId: string) {
    const result = await pool.query<{ used: number; resets_at: Date | null }>(
        `SELECT count(*)::int AS used, min(created_at) + interval '24 hours' AS resets_at
         FROM generation_jobs
         WHERE user_id = $1
            AND created_at > now() - interval '24 hours'
            AND (status <> 'failed' OR draft IS NOT NULL)`,
         [userId],
    );
    const { used, resets_at } = result.rows[0]!;

    return {
        used, 
        limit: config.DAILY_MIXTAPE_LIMIT, 
        resetsAt: resets_at,
    };
}

// GET /mixtapes/today -> { used, limit, resetsAt }, for "2 of 5 left today"
mixtapes.get("/today", async (_req, res) => {
    res.json(await mixtapesToday(res.locals.userId));
});

// List the user's mixtapes, newest first, with the details needed for the library.
// Optionally search by mixtape title, song title, or artist.
const listQuery = z.object({ q: z.string().trim().max(100).optional() });

// GET /mixtapes?q=bad omens -> { mixtapes: [...] }
mixtapes.get("/", async (req, res) => {
    const parsed = listQuery.safeParse(req.query);
    if (!parsed.success) {
        res.status(400).json({ error: "That search is too long." });
        return;
    }

    // Escape SQL wildcards so % and _ are treated as normal search characters.
    const q = parsed.data.q
        ? `%${parsed.data.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
        : null;

    const { rows } = await pool.query(
        `SELECT m.id, m.title, m.origin, m.created_at, m.updated_at, m.cover_image, 
                v.is_story, stats.track_count, stats.total_ms, stats.covers
         FROM mixtapes m
         JOIN mixtape_versions v ON v.id = m.current_version_id
         CROSS JOIN LATERAL (
             SELECT count(*)::int AS track_count,
                    coalesce(sum(t.length_ms), 0) AS total_ms,
                    (array_remove(array_agg(t.cover_url ORDER BY vt.position), NULL)) AS covers
             FROM version_tracks vt
             JOIN tracks t ON t.mbid = vt.recording_mbid
             WHERE vt.version_id = v.id
         ) stats
         WHERE m.user_id = $1
            AND ($2::text IS NULL
                    OR m.title ILIKE $2
                    OR EXISTS (
                        SELECT 1
                        FROM version_tracks vt
                        JOIN tracks t ON t.mbid = vt.recording_mbid
                        WHERE vt.version_id = v.id
                        AND (t.title ILIKE $2 OR t.artist ILIKE $2)
                    ))
         ORDER BY m.created_at DESC`,
        [res.locals.userId, q],
    );

    res.json({
        mixtapes: rows.map((m) => ({
            id: m.id,
            title: m.title,
            origin: m.origin === "rae_curated" ? "curated" : "generated",
            createdAt: m.created_at,
            updatedAt: m.updated_at,
            isStory: m.is_story,
            trackCount: m.track_count,
            totalMs: Number(m.total_ms), // bigint comes back from pg as a string
            covers: [...new Set<string>(m.covers ?? [])].slice(0, 4),
            coverUrl: imageUrl(m.cover_image, "coverSmall"), // mixtape cover shown instead of album covers
        })),
    });
});

// POST /mixtapes { prompt, answers, minutes, seeds, story } -> 202 {jobId}
// Does not wait for the mixtape: it queues a job and answers right away.
mixtapes.post("/", async(req, res) => {
    const parsed = draftRequestSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: "That request isn't quite right.", issues: parsed.error.issues });
        return;
    }

    const today = await mixtapesToday(res.locals.userId);
    if (today.used >= today.limit) {
        res.status(429).json({
            error: `That's ${today.used} mixtapes today. Come back tomorrow.`,
            resetsAt: today.resetsAt,
        })
        return;
    }

    // Save Rae preferences with the job so retries use the same ones.
    const input = { ...parsed.data, personal: await loadPersonal(res.locals.userId) };

    const result = await pool.query<{ id: string }>(
        `INSERT INTO generation_jobs (user_id, input)
         VALUES ($1, $2)
         RETURNING id`,
         [res.locals.userId, JSON.stringify(input)]
    );

    res.status(202).json({ jobId: result.rows[0]!.id });
});

// GET /jobs/active -> { job: { id, status, prompt } | null }, the newest mixtape
// still being made, so Home can show it if the person left the working screen.
jobs.get("/active", async (_req, res) => {
    const result = await pool.query<{ id: string; status: string; prompt: string }>(
        `SELECT id, status, input->>'prompt' AS prompt
         FROM generation_jobs
         WHERE user_id = $1
           AND mixtape_id IS NULL
           AND status IN ('queued', 'drafting', 'matching', 'saving')
         ORDER BY created_at DESC
         LIMIT 1`,
         [res.locals.userId],
    );
    
    res.json({ job: result.rows[0] ?? null });
});

// GET /jobs/:id -> { status, tracksTotal, tracksMatched, error, mixtapeId }
// The app asks every few seconds while it's working.
jobs.get("/:id", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such job." });
        return;
    }

    const result = await pool.query(
        `SELECT j.status, j.tracks_total, j.tracks_matched, j.error, v.mixtape_id,
                j.input, j.draft->>'title' AS draft_title
         FROM generation_jobs j
         LEFT JOIN mixtape_versions v ON v.id = j.result_version_id
         WHERE j.id = $1 AND j.user_id = $2`,
         [params.data.id, res.locals.userId]
    );

    const job = result.rows[0];
    if (!job) {
        res.status(404).json({ error: "No such job." });
        return;
    }

    res.json({
        status: job.status,
        tracksTotal: job.tracks_total,
        tracksMatched: job.tracks_matched,
        error: job.error,
        mixtapeId: job.mixtape_id,
        // Show the tape's name while mixing.
        title: job.draft_title ? finalTitle(job.draft_title, job.input) : null,
        // A new version of a tape or a new tape.
        kind: job.input.revision ? "version" : "tape",
    });
});

// POST /jobs/:id/retry -> 202, the job is queued again
jobs.post("/:id/retry", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such job." });
        return;
    }

    const result = await pool.query<{ status: string }>(
        `SELECT status
         FROM generation_jobs
         WHERE id = $1 AND user_id = $2`,
         [params.data.id, res.locals.userId]
    );

    const job = result.rows[0];
    if (!job) {
        res.status(404).json({ error: "No such job." });
        return;
    }

    if (job.status !== "failed") {
        res.status(409).json({ error: "Only a failed job can be tried again." });
        return;
    }

    await pool.query(
        `UPDATE generation_jobs
         SET status = 'queued', error = NULL, tracks_matched = 0, updated_at = now()
         WHERE id = $1`,
         [params.data.id]
    );

    res.status(202).json({ jobId: params.data.id });
});

// GET /mixtapes/:id -> the finished mixtape
mixtapes.get("/:id", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    const header = await pool.query(
        `SELECT m.id, m.title, m.origin, m.share_slug, m.cover_image, 
                v.id AS version_id, v.version_number, v.intro, v.is_story, 
                v.missing_seeds, v.summary, v.feedback,
                (SELECT id FROM generation_jobs
                WHERE mixtape_id = m.id 
                    AND status IN ('queued', 'drafting', 'matching', 'saving')
                ORDER BY created_at DESC LIMIT 1) AS pending_job_id
         FROM mixtapes m
         JOIN mixtape_versions v ON v.id = m.current_version_id
         WHERE m.id = $1 AND m.user_id = $2`,
         [params.data.id, res.locals.userId]
    );

    const mixtape = header.rows[0];
    if (!mixtape) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    const sides = await pool.query(
        `SELECT position, title, mood_line
         FROM version_sides
         WHERE version_id = $1
         ORDER BY position`,
         [mixtape.version_id]
    );

    const tracks = await pool.query(
        `SELECT vt.side_position, vt.note, vt.is_seed, t.mbid, t.title, t.artist, t.length_ms, t.cover_url
         FROM version_tracks vt
         JOIN tracks t ON t.mbid = vt.recording_mbid
         WHERE vt.version_id = $1
         ORDER BY vt.position`,
         [mixtape.version_id]
    );

    res.json({
        id: mixtape.id,
        title: mixtape.title,
        origin: mixtape.origin === "rae_curated" ? "curated" : "generated",
        shareSlug: mixtape.share_slug,
        coverUrl: imageUrl(mixtape.cover_image, "cover"),
        version: mixtape.version_number,
        feedback: mixtape.feedback, // what user asked to change
        pendingJobId: mixtape.pending_job_id, // a new version Rae is making right now
        intro: mixtape.intro,
        summary: mixtape.summary,
        isStory: mixtape.is_story,
        missingSeeds: mixtape.missing_seeds,
        sides: sides.rows.map((side) => ({
            title: cleanSideTitle(side.title),
            moodLine: side.mood_line,
            tracks: tracks.rows
                .filter((t) => t.side_position === side.position)
                .map((t) => ({
                    mbid: t.mbid,
                    title: t.title,
                    artist: t.artist,
                    lengthMs: t.length_ms,
                    coverUrl: t.cover_url,
                    note: t.note,
                    isSeed: t.is_seed
                }))
        }))
    });
});

const mixtapeUpdate = z.object({
    title: z.string().trim().min(1).max(80).optional(),
    cover: uploadedImage.nullable().optional(),
});

// PATCH /mixtapes/:id { title?, cover? } -> 204
// Rename a mixtape or change its cover. Null restores the album grid.
mixtapes.patch("/:id", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    const parsed = mixtapeUpdate.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            error: "Check the highlighted fields.",
            issues: parsed.error.issues,
        });
        return;
    }

    const { title, cover } = parsed.data;
    const userId = res.locals.userId;

    // Verify that a new cover belongs to this user.
    const coverPath = cover ? acceptUpload(cover, userId, "cover") : null;
    if (cover && !coverPath) {
        res.status(400).json({ error: "That picture didn't upload properly. Try again." });
        return;
    }

    // Update only provided fields and return the previous cover.
    const result = await pool.query<{ old_cover: string | null }>(
        `WITH old AS MATERIALIZED (
            SELECT id, cover_image
            FROM mixtapes
            WHERE id = $1 AND user_id = $2
            FOR UPDATE
        )
        UPDATE mixtapes AS m
        SET title = COALESCE($3, m.title),
            cover_image = CASE WHEN $4 THEN $5 ELSE m.cover_image END,
            updated_at = NOW()
        FROM old
        WHERE m.id = old.id
        RETURNING old.cover_image AS old_cover`,
        [params.data.id, userId, title ?? null, cover !== undefined, coverPath],
    );

    const old = result.rows[0];
    if (!old) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    res.status(204).end();

    // Clean up the cover if it was replaced or removed.
    if (cover !== undefined && old.old_cover !== coverPath) {
        await deleteImage(old.old_cover);
    }
});

// Delete a mixtape and its versions, but keep its daily usage counted.
mixtapes.delete("/:id", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    const userId = res.locals.userId;

    // Don't delete a mixtape while Rae is generating a new version.
    const busy = await pool.query(
        `SELECT 1
        FROM generation_jobs
        WHERE mixtape_id = $1
            AND status IN ('queued', 'drafting', 'matching', 'saving')
        LIMIT 1`,
        [params.data.id],
    );

    if (busy.rows.length > 0) {
        res.status(409).json({
            error: "Rae is still working on this tape. Try again when she's done.",
        });
        return;
    }

    const result = await pool.query<{ cover_image: string | null }>(
        `DELETE FROM mixtapes
        WHERE id = $1 AND user_id = $2
        RETURNING cover_image`,
        [params.data.id, userId],
    );

    const deleted = result.rows[0];
    if (!deleted) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    res.status(204).end();

    // Remove the custom cover from Cloudinary.
    await deleteImage(deleted.cover_image);
});

// What a version is made from: its prompt, answers, length, requested songs, and story mode.
function requestOf(version: {
    prompt: string | null;
    answers: DraftRequest["answers"] | null;
    is_story: boolean;
    minutes: number;
    seeds: DraftRequest["seeds"];
}): DraftRequest {
    return {
        prompt: version.prompt ?? "",
        answers: version.answers ?? [],
        minutes: version.minutes,
        seeds: version.seeds,
        story: version.is_story,
    };
}

// The tape as it is now, for Rae to start a new version from.
async function previousTape(
    versionId: string, 
    title: string, 
    versionNumber: number, 
    summary: string | null, 
    intro: string
): Promise<PreviousTape> {
    const [sides, tracks] = await Promise.all([
        pool.query<{ position: number; title: string; mood_line: string }>(
            `SELECT position, title, mood_line 
            FROM version_sides
            WHERE version_id = $1 
            ORDER BY position`,
            [versionId],
        ),
        pool.query<{ side_position: number; title: string; artist: string; note: string; is_seed: boolean }>(
            `SELECT vt.side_position, t.title, t.artist, vt.note, vt.is_seed
            FROM version_tracks vt 
            JOIN tracks t ON t.mbid = vt.recording_mbid
            WHERE vt.version_id = $1 
            ORDER BY vt.position`,
            [versionId],
        ),
    ]);

    return {
        title,
        versionNumber,
        summary,
        intro,
        sides: sides.rows.map((side) => ({
            title: side.title,
            moodLine: side.mood_line,
            tracks: tracks.rows
                .filter((t) => t.side_position === side.position)
                .map((t) => ({ 
                    title: t.title, 
                    artist: t.artist, 
                    note: t.note, 
                    isSeed: t.is_seed
                })),
        })),
    };
}

const versionBody = z.object({ feedback: z.string().trim().min(3).max(MAX_FEEDBACK) });

// POST /mixtapes/:id/versions { feedback } -> 202 { jobId }
// Rae makes a new version from the current one based on feedback. 
// It counts as a new tape, being the same amount of work.
mixtapes.post("/:id/versions", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    const body = versionBody.safeParse(req.body);
    if (!body.success) {
        res.status(400).json({ error: "Tell Rae what you'd like to change.", issues: body.error.issues });
        return;
    }

    const userId = res.locals.userId;

    const found = await pool.query(
        `SELECT m.id, m.title, v.id AS version_id, v.version_number, v.summary, v.intro,
                v.prompt, v.answers, v.is_story, v.minutes, v.seeds
        FROM mixtapes m
        JOIN mixtape_versions v ON v.id = m.current_version_id
        WHERE m.id = $1 AND m.user_id = $2`,
        [params.data.id, userId],
    );

    const tape = found.rows[0];
    if (!tape) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    // One new version at a time, so they can't override each other.
    const busy = await pool.query(
        `SELECT 1 FROM generation_jobs
        WHERE mixtape_id = $1 AND status IN ('queued', 'drafting', 'matching', 'saving')
        LIMIT 1`,
        [tape.id],
    );

    if (busy.rows.length > 0) {
        res.status(409).json({ error: "Rae is already making a new take of this tape." });
        return;
    }

    const today = await mixtapesToday(userId);
    if (today.used >= today.limit) {
        res.status(429).json({
            // Since a spot becomes available again after 24h, it's not a daily limit.
            // TO DO: Modify name and messages later to really match what the limit means now.
            error: `That's ${today.used} mixtapes today. Come back tomorrow.`,
            resetsAt: today.resetsAt,
        });
        return;
    }

    // Everything Rae needs goes with the job, so a retry makes the same version.
    const input = jobInputSchema.parse({
        ...requestOf(tape),
        title: tape.title,
        personal: await loadPersonal(userId),
        revision: {
            mixtapeId: tape.id,
            feedback: body.data.feedback,
            previous: await previousTape(tape.version_id, tape.title, tape.version_number, tape.summary, tape.intro),
        },
    });

    const job = await pool.query<{ id: string }>(
        `INSERT INTO generation_jobs (user_id, mixtape_id, input) 
        VALUES ($1, $2, $3) 
        RETURNING id`,
        [userId, tape.id, JSON.stringify(input)],
    );

    res.status(202).json({ jobId: job.rows[0]!.id });
});