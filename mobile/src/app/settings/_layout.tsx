import { Stack } from "expo-router";
import { colors } from "@/theme";

// Keeps all settings pages under the same auth guard.
export default function SettingsLayout() {
    return (
        <Stack
            screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
            }}
        />
    );
}