import { randomBytes } from "node:crypto";
import { pool } from "../db/pool";
import { type Draft, type DraftRequest } from "../rae/schemas"
import { type Assembled } from "./assemble";
import { cleanSideTitle } from "../rae/title";
import { PoolClient } from "pg";

// Writes a finished mixtape, or a new version of one, to the db.
export type SaveInput = {
    userId: string;
    request: DraftRequest;
    draft: Pick<Draft, "title" | "intro" | "summary">;
    assembled: Assembled;
}

type VersionInput = {
    mixtapeId: string;
    versionNumber: number;
    basedOnVersionId: string | null;
    source: "rae" | "feedback"; // first take should come as Rae generated, then the next ones from feedback
    feedback: string | null;
    request: DraftRequest;
    draft: Pick<Draft, "intro" | "summary">;
    assembled: Assembled;
};

// Save a version with its sides and tracks.
async function insertVersion(client: PoolClient, v: VersionInput): Promise<string> {
    const version = await client.query<{ id: string }>(
        `INSERT INTO mixtape_versions
            (mixtape_id, version_number, source, prompt, answers, feedback, intro, is_story, missing_seeds, summary, minutes, seeds, based_on_version_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        RETURNING id`,
        [
            v.mixtapeId,
            v.versionNumber,
            v.source,
            v.request.prompt,
            JSON.stringify(v.request.answers),
            v.feedback,
            v.draft.intro,
            v.request.story,
            JSON.stringify(v.assembled.missingSeeds),
            v.draft.summary,
            v.request.minutes,
            JSON.stringify(v.request.seeds),
            v.basedOnVersionId,
        ]
    );
    const versionId = version.rows[0]!.id;

    let position = 0;
    for (const [sidePosition, side] of v.assembled.sides.entries()) {
        await client.query(
            `INSERT INTO version_sides (version_id, position, title, mood_line)
            VALUES ($1, $2, $3, $4)`,
            [versionId, sidePosition, cleanSideTitle(side.title), side.moodLine]
        );

        for (const t of side.tracks) {
            await client.query(
                `INSERT INTO version_tracks (version_id, position, side_position, recording_mbid, note, is_seed)
                VALUES ($1, $2, $3, $4, $5, $6)`,
                [versionId, position, sidePosition, t.track.mbid, t.note, t.isSeed]
            );
            position++;
        }
    }

    await client.query(
        `UPDATE mixtapes
        SET current_version_id = $1, updated_at = now()
        WHERE id = $2`,
        [versionId, v.mixtapeId]
    );

    return versionId;
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        const result = await work(client);

        await client.query("COMMIT");
        return result;
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }
}

// Save a new mixtape and its first version.
export async function saveMixtape({ userId, request, draft, assembled }: SaveInput) {
    return inTransaction(async (client) => {
        // A random share link: /mixtape/<share_slug>.
        const shareSlug = randomBytes(9).toString("base64url");

        const mixtape = await client.query<{ id: string }>(
            `INSERT INTO mixtapes (user_id, title, origin, share_slug, last_version_number)
            VALUES ($1, $2, 'rae_generated', $3, 1)
            RETURNING id`,
            [userId, draft.title, shareSlug]
        );
        const mixtapeId = mixtape.rows[0]!.id;

        const versionId = await insertVersion(client, {
            mixtapeId, 
            versionNumber: 1, 
            basedOnVersionId: null,
            source: "rae", 
            feedback: null, 
            request, 
            draft, 
            assembled,
        });
        return { mixtapeId, versionId };
    });
}

// If Rae tries saving a version for a mixtape that does not exist anymore.
export class MixtapeGoneError extends Error {}

// Save a new take of an existing mixtape and makes it the current one.
// The title stays unchanged because the user may have renamed the mixtape.
export async function saveVersion(
    { mixtapeId, basedOnVersionId, feedback, request, draft, assembled }:
    { mixtapeId: string; basedOnVersionId: string | null; feedback: string } & Omit<SaveInput, "userId">,
) {
    return inTransaction(async (client) => {
        // Assign the next take number.
        // Prevent concurrent saves from getting the same number.
        // Deleted take numbers are never reused.
        const counted = await client.query<{ n: number }>(
            `UPDATE mixtapes 
            SET last_version_number = last_version_number + 1
            WHERE id = $1
            RETURNING last_version_number AS n`,
            [mixtapeId],
        );

        if (!counted.rows[0]) throw new MixtapeGoneError("That tape was deleted.");

        // The take it follows, if it still exists.
        const basedOn = basedOnVersionId
            ? await client.query(
                `SELECT 1 
                FROM mixtape_versions 
                WHERE id = $1 AND mixtape_id = $2`, 
                [basedOnVersionId, mixtapeId])
            : null;

        const versionId = await insertVersion(client, {
            mixtapeId, 
            versionNumber: counted.rows[0].n,
            basedOnVersionId: basedOn?.rows.length ? basedOnVersionId! : null, 
            source: "feedback", 
            feedback, 
            request, 
            draft, 
            assembled,
        });
        return { mixtapeId, versionId };
    });
}
