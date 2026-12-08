import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { askForChanges, getToday, MAX_FEEDBACK, type Today } from "@/api/mixtapes";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { PageHeader } from "@/components/PageHeader";
import { Screen } from "@/components/Screen";
import { TextField } from "@/components/TextField";
import { StarFourIcon } from "@/components/icons";
import { colors, space, type } from "@/theme";

// Suggestions to help describe a different direction.
const IDEAS = [
    "More hidden gems",
    "Dig a little deeper",
    "A darker atmosphere",
    "A cohesive sound",
    "A slower build",
    "More twists and turns",
];

// Ask Rae for another take on an existing mixtape.
export default function NewTakePage() {
    const { id } = useLocalSearchParams<{ id: string }>();

    const [feedback, setFeedback] = useState("");
    const [today, setToday] = useState<Today | null>(null);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        getToday().then(setToday).catch(() => {});
    }, []);

    const left = today ? Math.max(0, today.limit - today.used) : null;
    const outOfTapes = left === 0;

    function addIdea(idea: string) {
        setFeedback((current) => {
            const text = current.trimEnd();

            if (!text) return idea;

            const needsNewSentence = /[.!?]$/.test(text);
            const separator = needsNewSentence ? " " : ", ";
            const addition = needsNewSentence
                ? idea
                : idea.toLowerCase();

            return `${text}${separator}${addition}`.slice(0, MAX_FEEDBACK);
        });
    }

    async function send() {
        const message = feedback.trim();

        if (sending) return;

        if (message.length < 3) {
            setError("Tell Rae what you'd like to change.");
            return;
        }

        setSending(true);
        setError(null);

        try {
            const jobId = await askForChanges(id, message);

            // Replace this form, so Back from the progress screen returns to the tape.
            router.replace({ 
                pathname: "/jobs/[id]", 
                params: { id: jobId },
            });
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't reach Rae.");
            setSending(false);
        }
    }

    return (
        <Screen>
            <PageHeader title="New take" />

            <View style={styles.intro}>
                <Text style={styles.title}>What should we switch up?</Text>
                <Text style={styles.muted}>
                    More of something? Less of something else? Or maybe a completely different direction. I'm all ears.
                </Text>
            </View>

            <View style={styles.field}>
                <TextField
                    label="Your thoughts"
                    hideLabel
                    multiline
                    placeholder="Dig a little deeper, surprise me with some unexpected picks, and give the ending more impact..."
                    value={feedback}
                    onChangeText={setFeedback}
                    maxLength={MAX_FEEDBACK}
                />
                <Text style={styles.count}>
                    {feedback.length}/{MAX_FEEDBACK}
                </Text>
            </View>

            <View style={styles.ideas}>
                {IDEAS.map((idea) => (
                    <Chip key={idea} label={idea} onPress={() => addIdea(idea)} accessibilityLabel={`Add: ${idea}`} />
                ))}
            </View>

            <View style={styles.footer}>
                {error ? <Text style={styles.error}>{error}</Text> : null}
                {left !== null ? (
                    <Text style={styles.limit}>
                        {outOfTapes
                            ? "You've used all available tapes. Come back later."
                            : `${left} left. Each slot refreshes 24h after use.`}
                    </Text>
                ) : null}
                <Button title="Make a new take" icon={StarFourIcon} onPress={send} loading={sending} disabled={outOfTapes} />
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    intro: {
        gap: space.sm,
        marginTop: space.sm,
    },

    title: {
        ...type.title,
        color: colors.text,
    },

    muted: {
        ...type.body,
        color: colors.textMuted,
    },

    field: {
        gap: space.xs,
    },

    count: {
        ...type.small,
        color: colors.textMuted,
        textAlign: "right",
    },

    ideas: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: space.sm,
    },

    footer: {
        marginTop: "auto",
        gap: space.md,
        paddingTop: space.xl,
    },

    limit: {
        ...type.small,
        color: colors.textMuted,
        textAlign: "center",
    },

    error: {
        ...type.small,
        color: colors.error,
        textAlign: "center",
    },
});