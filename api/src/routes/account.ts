import { Router } from "express";
import { z } from "zod";
import { pool } from "../db/pool";
import { hashPassword, verifyPassword } from "../auth/password";
import { hashToken } from "../auth/tokens";
import { deleteImage } from "../images/cloudinary";
import { requireUser } from "./user";

// Changes to the account itself: email, password, sessions, and deleting it.
// Each one asks for the current password.
export const account = Router();
account.use(requireUser);

const password = z.string().min(1).max(200);

const emailBody = z.object({
    email: z.email().trim(),
    password,
});

const passwordBody = z.object({
    current: password,
    next: z.string().min(10).max(200), // same rule as sign up
});

const deleteBody = z.object({ password });

// True when the password is right for this user.
async function passwordMatches(userId: string, given: string): Promise<boolean> {
    const result = await pool.query<{ password_hash: string }>(
        `SELECT password_hash FROM users WHERE id = $1`,
        [userId]
    );
    const stored = result.rows[0]?.password_hash;

    return stored !== undefined && verifyPassword(given, stored);
}

// A wrong password is a 400, not a 401.
// Chorae treats a 401 as user logged out.
const WRONG_PASSWORD = "That's not your current password.";

// PUT /account/email { email, password } -> { user }
// For now the new address is used straight away.
// TO DO: Add confirmation link through email before saving changes.
account.put("/email", async (req, res) => {
    const parsed = emailBody.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: "Enter a valid email address.", issues: parsed.error.issues });
        return;
    }

    const { email, password: given } = parsed.data;
    const userId = res.locals.userId;

    if (!(await passwordMatches(userId, given))) {
        res.status(400).json({ error: WRONG_PASSWORD });
        return;
    }

    try {
        const result = await pool.query(
            `UPDATE users 
            SET email = $2
            WHERE id = $1
            RETURNING id, email, display_name, onboarded_at`,
            [userId, email]
        );
        const row = result.rows[0]!;

        res.json({
            user: {
                id: row.id,
                email: row.email,
                displayName: row.display_name,
                onboarded: row.onboarded_at !== null,
            },
        });
    } catch (err) {
        // Postgres code for breaking a UNIQUE rule (email taken).
        if ((err as { code?: string }).code === "23505") {
            res.status(409).json({ error: "There's already an account with that email." });
            return;
        }
        throw err;
    }
});

// PUT /account/password { current, next } -> 204
// Revoke all other sessions, and keep the current device signed in.
account.put("/password", async (req, res) => {
    const parsed = passwordBody.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: "Your new password needs 10 or more characters.", issues: parsed.error.issues });
        return;
    }

    const { current, next } = parsed.data;
    const userId = res.locals.userId;

    if (!(await passwordMatches(userId, current))) {
        res.status(400).json({ error: WRONG_PASSWORD });
        return;
    }

    const nextHash = await hashPassword(next);
    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        await client.query(
            `UPDATE users SET password_hash = $2 WHERE id = $1`,
            [userId, nextHash]
        );
        await client.query(
            `DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2`,
            [userId, hashToken(res.locals.token)]
        );
        await client.query("COMMIT");
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        client.release();
    }

    res.status(204).end();
});

// POST /account/logout-all -> 204
// Every session ends, including this one.
account.post("/logout-all", async (_req, res) => {
    await pool.query(
        `DELETE FROM sessions WHERE user_id = $1`, 
        [res.locals.userId]
    );

    res.status(204).end();
});

// DELETE /account { password } -> 204
// Deletes account and data.
// Remove avatar and banner stored in CLoudinary separately.
account.delete("/", async (req, res) => {
    const parsed = deleteBody.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: "Enter your password." });
        return;
    }

    const userId = res.locals.userId;

    if (!(await passwordMatches(userId, parsed.data.password))) {
        res.status(400).json({ error: WRONG_PASSWORD });
        return;
    }

    // Collect image paths before deleting the account.
    const images = await pool.query<{ path: string }>(
        `SELECT avatar_image AS path FROM users WHERE id = $1 AND avatar_image IS NOT NULL
        UNION ALL
        SELECT banner_image FROM users WHERE id = $1 AND banner_image IS NOT NULL
        UNION ALL
        SELECT cover_image FROM mixtapes WHERE user_id = $1 AND cover_image IS NOT NULL`,
        [userId]
    );

    await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);

    // The account is already gone. Remove images and see what fails.
    const results = await Promise.allSettled(
        images.rows.map(({ path }) => deleteImage(path)),
    );

    const failed = results.filter((result) => result.status === "rejected");

    if (failed.length > 0) {
        console.error(`Failed to delete ${failed.length} account images.`);
    }

    res.status(204).end();
});
