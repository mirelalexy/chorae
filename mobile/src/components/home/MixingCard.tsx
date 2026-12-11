import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { ActiveJob } from "@/api/mixtapes";
import { colors, radius, space, type } from "@/theme";
import { STAGES, stageOf } from "@/utils/jobs";
import { clockTime } from "@/utils/format";
import { XIcon } from "../icons";
import { confirm } from "@/utils/confirm";
import { useState } from "react";

type Props = {
    job: ActiveJob;
    onPress: () => void;
    onRetry: () => Promise<void>;
    onDismiss: () => void;
};

// The tape Rae is making right now, with how far along she is.
// If failed, it stays so it can be tried again.
export function MixingCard({ job, onPress, onRetry, onDismiss }: Props) {
    const title = job.kind === "version"
        ? `A new take of ${job.title ?? "your tape"}`
        : job.title ?? "Your new tape";

    if (job.status === "failed") {
        return (
            <FailedCard
                title={title}
                error={job.error}
                free={job.hasDraft}
                onRetry={onRetry}
                onDismiss={onDismiss}
            />
        );
    }

    const stage = stageOf(job.status, job.retryAt !== null);
    const now = job.retryAt
        ? `Trying again at ${clockTime(job.retryAt)}`
        : STAGES[Math.min(stage, STAGES.length - 1)];
    const count =
        job.status === "matching" && job.tracksTotal
            ? ` · ${job.tracksMatched} of ${job.tracksTotal}`
            : "";

    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={`In progress: ${title}. ${now}${count}. Open`}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
            <View style={styles.top}>
                <Text style={styles.label}>In progress</Text>
                <Text style={styles.stage} numberOfLines={1}>{now}{count}</Text>
            </View>

            <Text style={styles.title} numberOfLines={2}>{title}</Text>

            <View style={styles.bars} aria-hidden>
                {STAGES.map((text, index) => (
                    <View
                        key={text}
                        style={[
                            styles.bar,
                            index < stage && styles.barDone,
                            index === stage && styles.barNow,
                        ]}
                    />
                ))}
            </View>
        </Pressable>
    );
}

type FailedProps = {
    title: string;
    error: string | null;
    free: boolean;
    onRetry: () => Promise<void>;
    onDismiss: () => void;
};

function FailedCard({ title, error, free, onRetry, onDismiss }: FailedProps) {
    const [retrying, setRetrying] = useState(false);
    const [retryError, setRetryError] = useState<string | null>(null);

    async function retry() {
        if (retrying) return;

        setRetrying(true);
        setRetryError(null);

        try {
            await onRetry();
        } catch (err) {
            setRetryError(err instanceof Error ? err.message : "Couldn't try again.");
        } finally {
            setRetrying(false);
        }
    }

    // Hiding it gives up the free retry, so ask first.
    async function hide() {
        const sure = await confirm(
            "Hide this tape?",
            free
                ? "You won't be able to finish it later. It already used one of your slots, and hiding it won't give that back."
                : "You won't be able to finish it later.",
            "Hide"
        );

        if (sure) onDismiss();
    }

    return (
        <View style={styles.card}>
            <View style={styles.top}>
                <Text style={[styles.label, styles.labelFailed]}>Didn't work</Text>

                <Pressable
                    onPress={hide}
                    accessibilityRole="button"
                    accessibilityLabel="Hide this failed tape"
                    hitSlop={12}
                    style={({ pressed }) => pressed && styles.pressed}
                >
                    <XIcon color={colors.textMuted} size={16} />
                </Pressable>
            </View>

            <Text style={styles.title} numberOfLines={2}>{title}</Text>

            <View style={styles.messages}>
                <Text style={styles.message}>
                    {retryError ?? error ?? "Something went wrong while mixing it."}
                </Text>

                {free && !retryError && (
                    <Text style={styles.message}>
                        Rae already wrote this one, so trying again is free.
                    </Text>
                )}
            </View>
            
            <Pressable
                onPress={retry}
                disabled={retrying}
                accessibilityRole="button"
                accessibilityLabel="Try again"
                accessibilityState={{ busy: retrying }}
                style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
            >
                {retrying
                    ? <ActivityIndicator color={colors.textOnAccent} size="small" />
                    : <Text style={styles.retryText}>Try again</Text>}
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: colors.field,
        borderWidth: 1,
        borderColor: colors.line,
        borderRadius: radius.card,
        paddingVertical: space.md + 2,
        paddingHorizontal: space.lg,
        gap: space.sm + 2,
    },

    pressed: {
        opacity: 0.8,
    },

    top: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "baseline",
        gap: space.md,
    },

    label: {
        ...type.label,
        fontSize: 13,
        letterSpacing: 0.6,
        textTransform: "uppercase",
        color: colors.accent,
    },

    labelFailed: {
        color: colors.error,
    },

    message: {
        ...type.small,
        color: colors.textMuted,
    },

    messages: {
        gap: space.xs,
    },

    retry: {
        alignSelf: "flex-start",
        minWidth: 112,
        height: 40,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
        marginTop: space.xs,
    },

    retryText: {
        ...type.label,
        color: colors.textOnAccent,
    },

    stage: {
        ...type.small,
        color: colors.textMuted,
        flexShrink: 1,
    },

    title: {
        ...type.bodyMedium,
        fontSize: 17,
        color: colors.text,
    },

    bars: {
        flexDirection: "row",
        gap: 6,
    },

    bar: {
        flex: 1,
        height: 5,
        borderRadius: 3,
        backgroundColor: colors.line,
    },

    barDone: {
        backgroundColor: colors.accent,
    },

    barNow: {
        backgroundColor: "#8a6dbd", // halfway between line and accent: the stage Rae is on
    },
});
