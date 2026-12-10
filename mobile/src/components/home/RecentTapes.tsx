import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { MixtapeSummary } from "@/api/mixtapes";
import { TapeArt } from "@/components/tapes/TapeArt";
import { colors, space, type } from "@/theme";
import { daysAgo } from "@/utils/format";

const GAP = space.md;

type Props = {
    tapes: MixtapeSummary[];
    onOpen: (id: string) => void;
    onSeeAll: () => void;
};

// The last few tapes the user made or changed.
export function RecentTapes({ tapes, onOpen, onSeeAll }: Props) {
    const { width } = useWindowDimensions();
    // Three across, inside the screen's padding.
    const size = Math.floor((Math.min(width, 600) - space.xl * 2 - GAP * 2) / 3);

    return (
        <View style={styles.section}>
            <View style={styles.header}>
                <Text style={styles.heading} accessibilityRole="header">Jump back in</Text>
                <Pressable onPress={onSeeAll} accessibilityRole="link" hitSlop={12}>
                    <Text style={styles.all}>All tapes</Text>
                </Pressable>
            </View>

            <View style={styles.row}>
                {tapes.map((tape) => {
                    // A tape that has been remade says which take you'll open.
                    const detail = tape.take > 1 ? `Take ${tape.take}` : daysAgo(tape.updatedAt);

                    return (
                        <Pressable
                            key={tape.id}
                            onPress={() => onOpen(tape.id)}
                            accessibilityRole="button"
                            accessibilityLabel={`${tape.title}, ${detail}`}
                            style={({ pressed }) => [{ width: size }, styles.tape, pressed && styles.pressed]}
                        >
                            <TapeArt covers={tape.covers} coverUrl={tape.coverUrl} size={size} />
                            <Text style={styles.title} numberOfLines={1}>{tape.title}</Text>
                            <Text style={styles.detail} numberOfLines={1}>{detail}</Text>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    section: {
        gap: space.md,
    },

    header: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "baseline",
    },

    heading: {
        ...type.bodyMedium,
        fontSize: 18,
        lineHeight: 24,
        color: colors.text,
    },

    all: {
        ...type.label,
        color: colors.accent,
    },

    row: {
        flexDirection: "row",
        gap: GAP,
    },

    tape: {
        gap: space.xs + 2,
    },

    pressed: {
        opacity: 0.7,
    },

    title: {
        ...type.label,
        color: colors.text,
        marginTop: 2,
    },

    detail: {
        ...type.small,
        fontSize: 12,
        lineHeight: 16,
        color: colors.textMuted,
        marginTop: -4,
    },
});
