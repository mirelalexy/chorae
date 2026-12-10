import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// Small things the app remembers on this device, like a card the user closed.
// Web uses local storage, while mobile uses the same store as the login token.
// Nothing here is important: if reading fails, it acts as if it was never saved.

export async function getSaved(key: string): Promise<string | null> {
    try {
        if (Platform.OS === "web") {
            return globalThis.localStorage?.getItem(key) ?? null;
        }
        return await SecureStore.getItemAsync(key);
    } catch {
        return null;
    }
}

export async function save(key: string, value: string): Promise<void> {
    try {
        if (Platform.OS === "web") {
            globalThis.localStorage?.setItem(key, value);
            return;
        }
        await SecureStore.setItemAsync(key, value);
    } catch {
        // Not worth bothering the user about.
    }
}