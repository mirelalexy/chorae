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
                v.is_story, v.version_number, stats.track_count, stats.total_ms, stats.covers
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
            take: m.version_number, // the current take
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

// GET /jobs/active -> { job: { id, status, prompt, title, kind, tracksTotal, tracksMatched,
// error, retryAt, hasDraft } | null }
// The newest tape or take still being made, so Home can show its progress.
jobs.get("/active", async (_req, res) => {
    const result = await pool.query(
        `SELECT j.id, j.status, j.input, j.tracks_total, j.tracks_matched, j.error, j.run_after,
                j.draft->>'title' AS draft_title, (j.draft IS NOT NULL) AS has_draft, 
                m.title AS tape_title
        FROM generation_jobs j
        LEFT JOIN mixtapes m ON m.id = j.mixtape_id
        WHERE j.user_id = $1
            AND j.status IN ('queued', 'drafting', 'matching', 'saving')
                OR (j.status = 'failed' AND j.dismissed_at IS NULL
                    AND (j.draft IS NOT NULL OR j.updated_at > now() - interval '24 hours')))
         ORDER BY (j.status = 'failed'), j.created_at DESC
         LIMIT 1`,
        [res.locals.userId],
    );

    const job = result.rows[0];
    if (!job) {
        res.json({ job: null });
        return;
    }

    // A take keeps the title of its tape. A new tape has one once Rae has written it.
    const version = Boolean(job.input.revision);

    res.json({
        job: {
            id: job.id,
            status: job.status,
            prompt: job.input.prompt,
            title: version
                ? job.tape_title
                : job.draft_title ? finalTitle(job.draft_title, job.input) : null,
            kind: version ? "version" : "tape",
            tracksTotal: job.tracks_total,
            tracksMatched: job.tracks_matched,
            error: job.error,
            retryAt: retryAt(job),
            hasDraft: job.has_draft,
        },
    });
});

// When a job waiting on MusicBrainz goes again, or null when it is not waiting.
function retryAt(job: { status: string; run_after: Date | null }): Date | null {
    return job.status === "queued" && job.run_after && job.run_after > new Date() 
        ? job.run_after 
        : null;
}

// POST /jobs/:id/dismiss -> 204, a failed job stops showing on Home
jobs.post("/:id/dismiss", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such job." });
        return;
    }

    const result = await pool.query(
        `UPDATE generation_jobs 
        SET dismissed_at = now()
        WHERE id = $1 AND user_id = $2 AND status = 'failed'`,
        [params.data.id, res.locals.userId]
    );

    if (result.rowCount === 0) {
        res.status(404).json({ error: "No failed job to hide." });
        return;
    }

    res.status(204).end();
});

// GET /jobs/:id -> { status, tracksTotal, tracksMatched, error, mixtapeId, title, kind, retryAt }
// The app asks every few seconds while it's working.
jobs.get("/:id", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such job." });
        return;
    }

    const result = await pool.query(
        `SELECT j.status, j.tracks_total, j.tracks_matched, j.error, j.run_after, v.mixtape_id,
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
        // Set while it waits for MusicBrainz to be less busy.
        retryAt: retryAt(job),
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
        SET status = 'queued', error = NULL, tracks_matched = 0, 
            updated_at = now(), auto_retries = 0, 
            run_after = NULL, dismissed_at = NULL
        WHERE id = $1`,
        [params.data.id]
    );

    res.status(202).json({ jobId: params.data.id });
});

// GET /mixtapes/:id -> the finished mixtape
// ?version=2 shows take 2. Without it, shows the current take.
const versionQuery = z.object({
    version: z.coerce.number().int().positive().optional(),
});

mixtapes.get("/:id", async (req, res) => {
    const params = idParam.safeParse(req.params);
    const query = versionQuery.safeParse(req.query);

    if (!params.success || !query.success) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    const versionNumber = query.data.version ?? null;

    const header = await pool.query(
        `SELECT m.id, m.title, m.origin, m.share_slug, m.cover_image, 
                v.id AS version_id, v.version_number, v.intro, v.is_story, 
                v.missing_seeds, v.summary, v.feedback, v.based_on_version_id, v.id = m.current_version_id AS is_current,
                (SELECT version_number FROM mixtape_versions WHERE id = v.based_on_version_id) AS based_on,
                (SELECT count(*)::int FROM mixtape_versions WHERE mixtape_id = m.id) AS version_count,
                (SELECT id FROM generation_jobs
                WHERE mixtape_id = m.id 
                    AND status IN ('queued', 'drafting', 'matching', 'saving')
                ORDER BY created_at DESC LIMIT 1) AS pending_job_id
        FROM mixtapes m
        JOIN mixtape_versions v ON v.mixtape_id = m.id
            AND (CASE WHEN $3::int IS NULL THEN v.id = m.current_version_id ELSE v.version_number = $3 END)
        WHERE m.id = $1 AND m.user_id = $2`,
        [params.data.id, res.locals.userId, versionNumber]
    );

    const mixtape = header.rows[0];
    if (!mixtape) {
        res.status(404).json({ error: versionNumber ? "No such take." : "No such mixtape." });
        return;
    }

    // Songs on this take that weren't on the take it was made from.
    const added = mixtape.based_on_version_id
        ? await pool.query<{ recording_mbid: string }>(
            `SELECT recording_mbid FROM version_tracks WHERE version_id = $1
            EXCEPT
            SELECT recording_mbid FROM version_tracks WHERE version_id = $2`,
            [mixtape.version_id, mixtape.based_on_version_id],
        )
        : { rows: [] };
    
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
        isCurrent: mixtape.is_current,
        versionCount: mixtape.version_count,
        basedOn: mixtape.based_on, // the take number it was made from, or null if it's the first take
        newSongs: added.rows.map((r) => r.recording_mbid), // mbids not on the take it was made from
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

// Get the feedback history of a take, going back until the first take, oldest first.
// Rae needs to know the context of all the previous takes to offer better results.
async function previousFeedback(versionId: string): Promise<{ versionNumber: number; feedback: string }[]> {
    const result = await pool.query<{ version_number: number; feedback: string }>(
        `WITH RECURSIVE chain AS (
            SELECT id, based_on_version_id, version_number, feedback, 0 AS depth
            FROM mixtape_versions 
            WHERE id = $1

            UNION ALL

            SELECT p.id, p.based_on_version_id, p.version_number, p.feedback, c.depth + 1
            FROM mixtape_versions p 
            JOIN chain c ON p.id = c.based_on_version_id
            WHERE c.depth < 100
        )
        SELECT version_number, feedback 
        FROM chain 
        WHERE feedback IS NOT NULL 
        ORDER BY depth DESC`,
        [versionId],
    );

    return result.rows.map((r) => ({ 
        versionNumber: r.version_number, 
        feedback: r.feedback,
    }));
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
            basedOnVersionId: tape.version_id,
            feedbackHistory: await previousFeedback(tape.version_id),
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

const takeParams = z.object({ 
    id: z.uuid(), 
    number: z.coerce.number().int().positive(),
});

// Is Rae making a new take of this tape right now?
async function isGeneratingTake(mixtapeId: string): Promise<boolean> {
    const busy = await pool.query(
        `SELECT 1 
        FROM generation_jobs
        WHERE mixtape_id = $1 
            AND status IN ('queued', 'drafting', 'matching', 'saving')
        LIMIT 1`,
        [mixtapeId],
    );

    return busy.rows.length > 0;
}

// GET /mixtapes/:id/versions -> { versions: [...] } (newest first)
// Each take shows its origin and how its tracks differ from its parent.
mixtapes.get("/:id/versions", async (req, res) => {
    const params = idParam.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    const result = await pool.query(
        `SELECT v.version_number, v.source, v.feedback, v.created_at,
                v.id = m.current_version_id AS is_current,
                b.version_number AS based_on,
                (SELECT count(*)::int 
                 FROM version_tracks 
                 WHERE version_id = v.id) AS track_count,
                (SELECT coalesce(sum(t.length_ms), 0)
                 FROM version_tracks vt 
                 JOIN tracks t ON t.mbid = vt.recording_mbid
                 WHERE vt.version_id = v.id) AS total_ms,
                (SELECT count(*)::int 
                 FROM (
                    SELECT recording_mbid 
                    FROM version_tracks 
                    WHERE version_id = v.id
                    EXCEPT
                    SELECT recording_mbid 
                    FROM version_tracks 
                    WHERE version_id = v.based_on_version_id
                 ) added_tracks) AS added,
                (SELECT count(*)::int 
                 FROM (
                    SELECT recording_mbid 
                    FROM version_tracks 
                    WHERE version_id = v.based_on_version_id
                    EXCEPT 
                    SELECT recording_mbid 
                    FROM version_tracks 
                    WHERE version_id = v.id
                 ) removed_tracks) AS removed
        FROM mixtapes m
        JOIN mixtape_versions v ON v.mixtape_id = m.id
        LEFT JOIN mixtape_versions b ON b.id = v.based_on_version_id
        WHERE m.id = $1 AND m.user_id = $2
        ORDER BY v.version_number DESC`,
        [params.data.id, res.locals.userId],
    );

    if (result.rows.length === 0) {
        res.status(404).json({ error: "No such mixtape." });
        return;
    }

    res.json({
        versions: result.rows.map((v) => {
            const changes = v.based_on === null
                ? null
                : {
                    added: v.added,
                    kept: v.track_count - v.added,
                    removed: v.removed,
                };

            return {
                number: v.version_number,
                createdAt: v.created_at,
                feedback: v.feedback,
                isCurrent: v.is_current,
                basedOn: v.based_on,
                trackCount: v.track_count,
                totalMs: Number(v.total_ms),
                changes,
            };
        }),
    });
});

// Message shown when the user tries to modify a tape while Rae is generating a new take. 
const BUSY = "Rae is making a new take of this tape. Try again when she's done.";

// POST /mixtapes/:id/versions/:number/restore -> 204
// Makes that take the current one.
// Nothing is deleted or copied: every other take stays, ready to restore too.
mixtapes.post("/:id/versions/:number/restore", async (req, res) => {
    const params = takeParams.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such take." });
        return;
    }

    // Prevent restoring a take while Rae is generating another one, which could overwrite the restored take.
    if (await isGeneratingTake(params.data.id)) {
        res.status(409).json({ error: BUSY });
        return;
    }

    const result = await pool.query(
        `UPDATE mixtapes m
        SET current_version_id = v.id, updated_at = now()
        FROM mixtape_versions v
        WHERE m.id = $1 AND m.user_id = $2 AND v.mixtape_id = m.id AND v.version_number = $3
        RETURNING m.id`,
        [params.data.id, res.locals.userId, params.data.number],
    );

    if (!result.rowCount) {
        res.status(404).json({ error: "No such take." });
        return;
    }
    res.status(204).end();
});

// DELETE /mixtapes/:id/versions/:number -> 204
// The current take cannot be deleted. The user must restore another take first.
// Takes based on the deleted one are linked to its own parent instead.
mixtapes.delete("/:id/versions/:number", async (req, res) => {
    const params = takeParams.safeParse(req.params);
    if (!params.success) {
        res.status(404).json({ error: "No such take." });
        return;
    }

    if (await isGeneratingTake(params.data.id)) {
        res.status(409).json({ error: BUSY });
        return;
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        const found = await client.query<{ id: string; based_on_version_id: string | null; is_current: boolean }>(
            `SELECT v.id, v.based_on_version_id, v.id = m.current_version_id AS is_current
            FROM mixtapes m
            JOIN mixtape_versions v ON v.mixtape_id = m.id
            WHERE m.id = $1 AND m.user_id = $2 AND v.version_number = $3
            FOR UPDATE OF m`,
            [params.data.id, res.locals.userId, params.data.number],
        );
        const take = found.rows[0];

        if (!take) {
            await client.query("ROLLBACK");
            res.status(404).json({ error: "No such take." });
            return;
        }

        if (take.is_current) {
            await client.query("ROLLBACK");
            res.status(409).json({ error: "That's the take you're on. Restore another one first, then delete this one." });
            return;
        }

        // Preserve the version history by linking its children to its parent.
        await client.query(
            `UPDATE mixtape_versions 
            SET based_on_version_id = $2 
            WHERE based_on_version_id = $1`,
            [take.id, take.based_on_version_id],
        );
        // Delete the take and its associated tracks. 
        // The generation job counts even after its take is deleted.
        await client.query(`DELETE FROM mixtape_versions WHERE id = $1`, [take.id]);

        await client.query("COMMIT");
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }

    res.status(204).end();
});