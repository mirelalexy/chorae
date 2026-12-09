import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { listTakes, type Take } from "@/api/mixtapes";
import { CaretRightIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Screen } from "@/components/Screen";
import { colors, radius, space, type } from "@/theme";
import { duration } from "@/utils/format";

// Every take of a tape, newest first: what was asked for each time, and what changed.
export default function Takes() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const [takes, setTakes] = useState<Take[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Loaded whenever the page comes into view, so it's right after a restore or a delete.
    useFocusEffect(
        useCallback(() => {
            let current = true;
            listTakes(id)
                .then((found) => {
                    if (!current) return;
                    setTakes(found);
                    setError(null);
                })
                .catch((err) => current && setError(err instanceof Error ? err.message : "Couldn't load the takes."));
            return () => {
                current = false;
            };
        }, [id]),
    );

    function open(take: Take) {
        // The current take is the tape page itself.
        if (take.isCurrent) router.back();
        else router.push({ pathname: "/mixtapes/[id]", params: { id, version: String(take.number) } });
    }

    return (
        <Screen>
            <PageHeader title="Takes" />

            <Text style={styles.intro}>Every take is saved. Open one to see it, restore it, or delete it.</Text>

            {!takes ? (
                error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.textMuted} style={styles.loading} />
            ) : (
                <View style={styles.list}>
                    {takes.map((take) => (
                        <TakeRow key={take.number} take={take} onPress={() => open(take)} />
                    ))}
                </View>
            )}
        </Screen>
    );
}

function TakeRow({ take, onPress }: { take: Take; onPress: () => void }) {
    const date = new Date(take.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const songs = `${take.trackCount} ${take.trackCount === 1 ? "song" : "songs"} · ${duration(take.totalMs)}`;

    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={`Take ${take.number}${take.isCurrent ? ", current" : ""}, ${date}`}
            style={({ pressed }) => [styles.row, take.isCurrent && styles.rowCurrent, pressed && styles.pressed]}
        >
            <View style={styles.text}>
                <View style={styles.titleRow}>
                    <Text style={styles.title}>Take {take.number}</Text>
                    {take.isCurrent ? <Text style={styles.badge}>Current</Text> : null}
                    <Text style={styles.date}>{date}</Text>
                </View>

                <Text style={styles.asked} numberOfLines={2}>
                    {take.feedback ? `“${take.feedback}”` : "The first take"}
                </Text>

                {take.changes ? (
                    <Text style={styles.detail}>
                        From take {take.basedOn} · {take.changes.added} new, {take.changes.kept} kept, {take.changes.removed} gone
                    </Text>
                ) : null}

                <Text style={styles.detail}>{songs}</Text>
            </View>

            <CaretRightIcon color={colors.textMuted} size={16} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    intro: {
        ...type.body,
        color: colors.textMuted,
        marginTop: space.sm,
    },

    loading: {
        marginTop: space.xxl,
    },

    list: {
        gap: space.md,
    },

    row: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.card,
        backgroundColor: colors.field,
        borderWidth: 1,
        borderColor: colors.line,
    },

    rowCurrent: {
        borderColor: colors.accent,
    },

    pressed: {
        opacity: 0.75,
    },

    text: {
        flex: 1,
        gap: 4,
    },

    titleRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
    },

    title: {
        ...type.bodyMedium,
        color: colors.text,
    },

    badge: {
        ...type.small,
        fontFamily: type.label.fontFamily,
        color: colors.textOnAccent,
        backgroundColor: colors.accent,
        paddingHorizontal: space.sm,
        borderRadius: radius.pill,
        overflow: "hidden",
    },

    date: {
        ...type.small,
        color: colors.textMuted,
        marginLeft: "auto",
    },

    asked: {
        ...type.body,
        color: colors.text,
    },

    detail: {
        ...type.small,
        color: colors.textMuted,
    },

    error: {
        ...type.small,
        color: colors.error,
        textAlign: "center",
    },
});