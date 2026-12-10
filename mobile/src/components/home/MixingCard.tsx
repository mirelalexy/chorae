import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ActiveJob } from "@/api/mixtapes";
import { colors, radius, space, type } from "@/theme";
import { STAGES, stageOf } from "@/utils/jobs";

type Props = {
    job: ActiveJob;
    onPress: () => void;
};

// The tape Rae is making right now, with how far along she is.
export function MixingCard({ job, onPress }: Props) {
    const stage = stageOf(job.status);
    const now = STAGES[Math.min(stage, STAGES.length - 1)];
    const count =
        job.status === "matching" && job.tracksTotal
            ? ` · ${job.tracksMatched} of ${job.tracksTotal}`
            : "";

    const title = job.kind === "version"
        ? `A new take of ${job.title ?? "your tape"}`
        : job.title ?? "Your new tape";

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
