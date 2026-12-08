import { api } from "./client";
import { UploadedImage } from "./uploads";

export type JobStatus = "queued" | "drafting" | "matching" | "saving" | "done" | "failed";

export type ActiveJob = {
    id: string; 
    status: JobStatus; 
    prompt: string;
};

export type Job = {
    status: JobStatus;
    tracksTotal: number | null;
    tracksMatched: number;
    error: string | null;
    mixtapeId: string | null;
    title: string | null; // the tape's name, once Rae has written it
    kind: "tape" | "version"; // a new tape, or a new take of one
};

export type MixtapeSummary = {
    id: string;
    title: string;
    origin: "generated" | "curated";
    createdAt: string;
    updatedAt: string;
    isStory: boolean;
    trackCount: number;
    totalMs: number;
    covers: string[];
    coverUrl: string | null;
};

export type Today = { 
    used: number; 
    limit: number; 
    resetsAt: string | null 
};

export type Question = { 
    text: string; 
    suggestions: string[] 
};

export type Answer = { 
    question: string; 
    answer: string 
};

export type Seed = { 
    title: string; 
    artist: string 
};

type Song = {
    mbid: string;
    title: string;
    artist: string;
    coverUrl: string | null;
};

export type SongResult = Song & {
    year: string | null;
};

export type Track = Song & {
    lengthMs: number | null;
    note: string;
    isSeed: boolean;
};

type Side = {
    title: string;
    moodLine: string;
    tracks: Track[];
};

export type NewMixtape = {
    prompt: string;
    answers: Answer[];
    minutes: number;
    seeds: Seed[];
    story: boolean;
    title?: string; // user's own name for it, Rae names it otherwise
};

export type Mixtape = {
    id: string;
    title: string;
    origin: "generated" | "curated";
    shareSlug: string;
    coverUrl: string | null;
    version: number;
    feedback: string | null; // what the user asked to change
    pendingJobId: string | null; // a new take Rae is making right now
    intro: string;
    summary: string;
    isStory: boolean;
    missingSeeds: Seed[];
    sides: Side[];
};

// Library and daily generation limit.
export async function getActiveJob(): Promise<ActiveJob | null> {
    const res = await api<{ job: ActiveJob | null }>("/jobs/active");
    return res.job;
}

export async function listMixtapes(q?: string): Promise<MixtapeSummary[]> {
    const res = await api<{ mixtapes: MixtapeSummary[] }>(q ? `/mixtapes?q=${encodeURIComponent(q)}` : "/mixtapes");
    return res.mixtapes;
}

export async function getToday(): Promise<Today> {
    return api<Today>("/mixtapes/today");
}

// Search and prepare a new mixtape.
export async function searchSongs(q: string): Promise<SongResult[]> {
    const res = await api<{ songs: SongResult[] }>(`/search/songs?q=${encodeURIComponent(q)}`);
    return res.songs;
}

export async function askQuestions(prompt: string, seeds: Seed[]): Promise<Question[]> {
    const res = await api<{ questions: Question[] }>("/rae/questions", { method: "POST", body: { prompt, seeds } });
    return res.questions;
}

export const MAX_FEEDBACK = 1000;

// Ask Rae for a new take of a tape. Answers right away with the job to follow while Rae works.
export async function askForChanges(id: string, feedback: string): Promise<string> {
    const res = await api<{ jobId: string }>(`/mixtapes/${id}/versions`, { method: "POST", body: { feedback } });
    return res.jobId;
}

// This also answers right away with the job to follow.
export async function createMixtape(input: NewMixtape): Promise<string> {
    const res = await api<{ jobId: string }>("/mixtapes", { method: "POST", body: input });
    return res.jobId;
}

// Follow generation progress and retrieve the finished mixtape.
export async function getJob(id: string): Promise<Job> {
    return api<Job>(`/jobs/${id}`);
}

export async function retryJob(id: string): Promise<void> {
    await api(`/jobs/${id}/retry`, { method: "POST" });
}

export async function getMixtape(id: string): Promise<Mixtape> {
    return api<Mixtape>(`/mixtapes/${id}`);
}

// Rename a tape, or give it a cover of its own (null goes back to the album covers grid).
export async function updateMixtape(id: string, changes: { title?: string; cover?: UploadedImage | null }): Promise<void> {
    await api(`/mixtapes/${id}`, { method: "PATCH", body: changes });
}

export async function deleteMixtape(id: string): Promise<void> {
    await api(`/mixtapes/${id}`, { method: "DELETE" });
}