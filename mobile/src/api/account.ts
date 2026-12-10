import { api } from "./client";
import type { User } from "@/auth/AuthProvider";

// Account management. Changes require the current password.

export async function changeEmail(email: string, password: string): Promise<User> {
    const res = await api<{ user: User }>("/account/email", { method: "PUT", body: { email, password } });
    return res.user;
}

// Keeps the current session active and revokes all others.
export async function changePassword(current: string, next: string): Promise<void> {
    await api("/account/password", { method: "PUT", body: { current, next } });
}

// Ends every session, including this one.
export async function logOutEverywhere(): Promise<void> {
    await api("/account/logout-all", { method: "POST" });
}

export async function deleteAccount(password: string): Promise<void> {
    await api("/account", { method: "DELETE", body: { password } });
}