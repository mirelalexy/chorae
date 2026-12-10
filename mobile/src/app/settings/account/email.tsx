import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { changeEmail } from "@/api/account";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { colors, space, type } from "@/theme";

export default function ChangeEmail() {
    const { user, refreshUser } = useAuth();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const trimmedEmail = email.trim();
    const unchanged = trimmedEmail.toLowerCase() === user?.email.toLowerCase();
    
    const canSave = trimmedEmail.length > 0 && password.length > 0 && !unchanged;

    async function save() {
        if (!canSave || saving) return;

        setSaving(true);
        setError(null);

        try {
            await changeEmail(email.trim(), password);
            await refreshUser();
            router.back();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't change your email.");
        } finally {
            setSaving(false);
        }
    }

    return (
        <Screen>
            <PageHeader title="Email address" />

            <View style={styles.intro}>
                <Text style={styles.label}>Current email</Text>
                <Text style={styles.current}>{user?.email}</Text>
            </View>

            <View style={styles.fields}>
                <TextField
                    label="New email"
                    placeholder="you@example.com"
                    value={email}
                    onChangeText={setEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    textContentType="emailAddress"
                />

                <TextField
                    label="Your password"
                    placeholder="To check it's you"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoComplete="current-password"
                    textContentType="password"
                />

                <Text style={styles.note}>
                    You'll log in with the new email from now on.
                </Text>
            </View>

            <View style={styles.footer}>
                {error && <Text style={styles.error}>{error}</Text>}
                <Button 
                    title="Change email" 
                    onPress={save} 
                    loading={saving}
                    disabled={!canSave || saving} 
                />
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    intro: {
        gap: space.xs,
        marginTop: space.sm,
    },

    label: {
        ...type.label,
        color: colors.textMuted,
    },

    current: {
        ...type.bodyMedium,
        color: colors.text,
    },

    fields: {
        gap: space.lg,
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
