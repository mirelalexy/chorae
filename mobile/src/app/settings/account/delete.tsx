import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { deleteAccount } from "@/api/account";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/PageHeader";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { colors, space, type } from "@/theme";
import { confirm } from "@/utils/confirm";

const GONE = [
    "Every tape and every take",
    "Your taste, your note to Rae, and avoided artists",
    "Your profile, pictures, and favorites",
];

export default function DeleteAccount() {
    const { forgetLogin } = useAuth();

    const [password, setPassword] = useState("");
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function remove() {
        if (!password || deleting) return;

        const sure = await confirm(
            "Delete your account?",
            "Your tapes and everything Rae knows about you will be gone. This cannot be undone.",
            "Delete",
        );
        if (!sure) return;

        setDeleting(true);
        setError(null);

        try {
            await deleteAccount(password);
            // Clear the local session and return to the start.
            await forgetLogin();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't delete your account.");
        } finally {
            setDeleting(false);
        }
    }

    return (
        <Screen>
            <PageHeader title="Delete account" />

            <View style={styles.intro}>
                <Text style={styles.title}>Every mixtape has an ending.</Text>
                <Text style={styles.text}>Deleting your account removes, for good:</Text>

                <View style={styles.list}>
                    {GONE.map((item) => (
                        <Text key={item} style={styles.text}>{`•  ${item}`}</Text>
                    ))}
                </View>
            </View>

            <TextField
                label="Your password"
                placeholder="To check it's you"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="current-password"
                textContentType="password"
            />

            <View style={styles.footer}>
                {error && <Text style={styles.error}>{error}</Text>}
                <Button
                    title="Delete my account"
                    variant="danger"
                    onPress={remove}
                    loading={deleting}
                    disabled={!password || deleting}
                />
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    intro: {
        gap: space.md,
        marginTop: space.sm,
    },

    title: {
        ...type.title,
        color: colors.text,
    },

    text: {
        ...type.body,
        color: colors.textMuted,
    },

    list: {
        gap: space.xs,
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
