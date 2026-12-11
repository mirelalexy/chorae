import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
    dismissJob,
    getActiveJob,
    getToday,
    listMixtapes,
    retryJob,
    type ActiveJob,
    type MixtapeSummary,
    type Today,
} from "@/api/mixtapes";
import { getProfile } from "@/api/profile";
import { getRaePreferences } from "@/api/rae";
import { nextCheckIn } from "@/utils/jobs";

const POLL_MS = 3000;
const RECENT = 3;

// Everything Home shows. Reloaded whenever the screen comes into focus.
// While Rae is mixing, her progress is checked every few seconds.
export function useHome() {
    const [job, setJob] = useState<ActiveJob | null>(null);
    const [recent, setRecent] = useState<MixtapeSummary[] | null>(null);
    const [today, setToday] = useState<Today | null>(null);
    const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
    // Wait until load, so note card doesn't flash in and out.
    const [hasNote, setHasNote] = useState<boolean | null>(null);
    const [focused, setFocused] = useState(false);

    const loadTapes = useCallback(async () => {
        const [tapes, loadedToday] = await Promise.all([
            listMixtapes(), 
            getToday(),
        ]);

        // Most recently touched first: a new take or a rename brings a tape back up.
        const sorted = [...tapes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

        return { 
            recent: sorted.slice(0, RECENT), 
            today: loadedToday,
        };
    }, []);

    useFocusEffect(
        useCallback(() => {
            let current = true;
            setFocused(true);

            // Each part loads on its own, so a failure doesn't empty the whole page.
            getActiveJob()
                .then((found) => current && setJob(found))
                .catch(() => {});

            loadTapes()
                .then((loaded) => {
                    if (!current) return;

                    setRecent(loaded.recent);
                    setToday(loaded.today);
                })
                .catch(() => {});

            getProfile()
                .then((page) => current && setAvatarUrl(page.profile.avatarUrl))
                .catch(() => {});

            getRaePreferences()
                .then((prefs) => current && setHasNote(Boolean(prefs.note?.trim())))
                .catch(() => {});

            return () => {
                current = false;
                setFocused(false);
            };
        }, [loadTapes])
    );

    // Follow the tape being made. Once it finishes, refresh the tape list.
    // A failed job stays until tried again or hidden.
    const jobId = job && job.status !== "failed" ? job.id : null;

    useEffect(() => {
        if (!focused || !jobId) return;

        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;

        async function check() {
            let wait = POLL_MS;

            try {
                const next = await getActiveJob();
                if (stopped) return;

                setJob(next);
                wait = nextCheckIn(next?.retryAt, POLL_MS);

                if (next?.id !== jobId) {
                    const loaded = await loadTapes();
                    if (stopped) return;

                    setRecent(loaded.recent);
                    setToday(loaded.today);
                }
            } catch {
                // Try again on the next check.
            }

            if (!stopped) timer = setTimeout(check, wait);
        }

        timer = setTimeout(check, POLL_MS);

        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }, [focused, jobId, loadTapes]);

    // Retry a failed job. No new draft needed.
    const retry = useCallback(async () => {
        if (!job) return;

        await retryJob(job.id);
        setJob(await getActiveJob());
    }, [job]);

    // Hide a failed job, and show whatever comes next.
    const dismiss = useCallback(async () => {
        if (!job) return;
        setJob(null);

        await dismissJob(job.id).catch(() => {});
        setJob(await getActiveJob().catch(() => null));
    }, [job]);

    return { job, recent, today, avatarUrl, hasNote, retry, dismiss };
}
