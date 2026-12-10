import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { changePassword } from "@/api/account";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { colors, space, type } from "@/theme";

// Keep in sync with sign up validation.
const MIN_PASSWORD = 10;

export default function ChangePassword() {
    const [current, setCurrent] = useState("");
    const [next, setNext] = useState("");
    const [repeat, setRepeat] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Show validation errors only after the user starts typing.
    const tooShort = next.length > 0 && next.length < MIN_PASSWORD;
    const mismatch = repeat.length > 0 && repeat !== next;
    const canSave = current.length > 0 && next.length >= MIN_PASSWORD && repeat === next;

    async function save() {
        if (!canSave || saving) return;

        setSaving(true);
        setError(null);

        try {
            await changePassword(current, next);
            router.back();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't change your password.");
        } finally {
            setSaving(false);
        }
    }

    return (
        <Screen>
            <PageHeader title="Change password" />

            <View style={styles.fields}>
                <TextField
                    label="Current password"
                    value={current}
                    onChangeText={setCurrent}
                    secureTextEntry
                    autoComplete="current-password"
                    textContentType="password"
                />

                <TextField
                    label="New password"
                    placeholder="10 or more characters"
                    value={next}
                    onChangeText={setNext}
                    error={tooShort ? "Use 10 or more characters." : undefined}
                    secureTextEntry
                    autoComplete="new-password"
                    textContentType="newPassword"
                />

                <TextField
                    label="Confirm new password"
                    value={repeat}
                    onChangeText={setRepeat}
                    error={mismatch ? "These don't match." : undefined}
                    secureTextEntry
                    autoComplete="new-password"
                    textContentType="newPassword"
                />

                <Text style={styles.note}>
                    Your other devices will be signed out. This one stays logged in.
                </Text>
            </View>

            <View style={styles.footer}>
                {error && <Text style={styles.error}>{error}</Text>}
                <Button 
                    title="Change password"
                    onPress={save}
                    loading={saving}
                    disabled={!canSave || saving}
                />
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    fields: {
        gap: space.lg,
        marginTop: space.sm,
    },

    note: {
        ...type.small,
        color: colors.textMuted,
    },

    footer: {
        marginTop: "auto",
        paddingTop: space.lg,
        gap: space.md,
    },

    error: {
        ...type.small,
        color: colors.error,
    },
});
