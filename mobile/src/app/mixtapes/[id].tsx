import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, space, type } from "@/theme";
import { useMixtape } from "@/hooks/useMixtape";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { coversOf, mixOf, seedsOf } from "@/utils/mixtape";
import { TapeCover } from "@/components/tape/TapeCover";
import { KIND } from "@/components/tapes/TapeItem";
import { duration } from "@/utils/format";
import { Section } from "@/components/Section";
import { MixBar } from "@/components/tape/MixBar";
import { COVER_ROW_ITEM_SIZE, CoverRow } from "@/components/CoverRow";
import { AlbumCover } from "@/components/AlbumCover";
import { RaeNote } from "@/components/tape/RaeNote";
import { SideChapter } from "@/components/tape/SideChapter";
import { TextButton } from "@/components/TextButton";
import { Button } from "@/components/Button";
import { StarFourIcon } from "@/components/icons";

export default function MixtapePage() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const insets = useSafeAreaInsets();
    const { tape, error, loading } = useMixtape(id);

    if (!tape) {
        return (
            <View style={[
                styles.center, 
                { paddingTop: insets.top }
                ]}
            >
                {loading ? (
                    <ActivityIndicator color={colors.textMuted} />
                ) : (
                    <Text style={styles.error}>{error ?? "Couldn't load this tape."}</Text>
                )}
            </View>
        );
    }

    const tracks = tape.sides.flatMap((side) => side.tracks);
    const totalMs = tracks.reduce((sum, track) => sum + (track.lengthMs ?? 0), 0);
    const seeds = seedsOf(tape);
    const mix = mixOf(tape);

    // Keep track numbers continuous across sides.
    let nextTrack = 1;

    return (
        <ScrollView
            style={styles.page}
            contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
        >
            <TapeCover 
                covers={coversOf(tape)} 
                coverUrl={tape.coverUrl}
                onEdit={() => router.push({
                    pathname: "/mixtapes/edit/[id]",
                    params: { id: tape.id },
                })}
            />

            <View style={styles.body}>
                <Text style={styles.kind}>
                    {KIND[tape.origin]}
                    {tape.version > 1 ? ` · Take ${tape.version}` : ""}
                </Text>
                <Text style={styles.title} accessibilityRole="header">
                    {tape.title}
                </Text>

                <Text style={styles.meta}>
                    {tracks.length} {tracks.length === 1 ? "song" : "songs"} · {duration(totalMs)} · {tape.sides.length} {tape.sides.length > 1 ? "sides" : "side"}
                </Text>

                <Text style={styles.summary}>{tape.summary}</Text>

                {tape.feedback && (
                    <Text style={styles.asked}>{`You asked: “${tape.feedback}”`}</Text>
                )}

                {tape.pendingJobId && (
                    <View style={styles.pending}>
                        <Text style={styles.pendingText}>Rae is making a new take of this tape.</Text>
                        <TextButton
                            title="See progress"
                            onPress={() => router.push({ 
                                pathname: "/jobs/[id]", 
                                params: { id: tape.pendingJobId! },
                            })}
                        />
                    </View>
                )}

                {seeds.length > 0 && (
                    <Section
                        title="Your inspiration"
                        aside={`${seeds.length} ${seeds.length > 1 ? "songs" : "song"}`}
                    >
                        <CoverRow 
                            items={seeds.map(({ track, place }) => ({
                                key: track.mbid,
                                art: (
                                    <AlbumCover 
                                        url={track.coverUrl}
                                        title={track.title}
                                        size={COVER_ROW_ITEM_SIZE}
                                    />
                                ),
                                title: track.title,
                                details: [track.artist, place]
                            }))}
                        />
                    </Section>
                )}

                {tape.missingSeeds.length > 0 && (
                    <Text style={styles.missing}>
                        Rae couldn't find
                        {tape.missingSeeds.map((seed) => `${seed.title} by ${seed.artist}`).join(", ")},
                        so the tape was made without {tape.missingSeeds.length === 1 ? "it" : "them"}.
                    </Text>
                )}

                <View style={styles.note}>
                    <RaeNote text={tape.intro} />
                </View>

                <Section title="The mix">
                    <MixBar yours={mix.yours} rae={mix.rae} />
                </Section>

                <Section title="Tracks" subtitle="Open a side, then tap a song to read why it's here.">
                    {tape.sides.map((side, index) => {
                        const start = nextTrack;
                        nextTrack += side.tracks.length;

                        return (
                            <SideChapter
                                key={index}
                                side={side}
                                index={index}
                                start={start}
                                startOpen={index === 0}
                            />
                        );
                    })}
                </Section>

                {tape.pendingJobId ? null : (
                    <Section
                        title="Not quite right?"
                        subtitle="We can keep the parts that feel right and give the rest a new direction."
                    >
                        <View style={styles.newTake}>
                            <Button
                                title="Start a new take"
                                icon={StarFourIcon}
                                onPress={() => router.push({ 
                                    pathname: "/mixtapes/revise/[id]", 
                                    params: { id: tape.id },
                                })}
                            />
                            <Text style={styles.footnote}>Your current take isn't going anywhere.</Text>
                        </View>
                    </Section>
                )}
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    page: {
        flex: 1,
        backgroundColor: colors.background,
    },

    center: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: space.xl,
        backgroundColor: colors.background,
    },

    // Overlap the artwork (gradient).
    body: {
        paddingHorizontal: space.xl,
        marginTop: -64,
    },

    title: {
        ...type.title,
        fontSize: 36,
        lineHeight: 40,
        letterSpacing: -0.9,
        color: colors.text,
    },

    meta: {
        ...type.body,
        fontSize: 15,
        color: colors.textMuted,
    },

    missing: {
        ...type.small,
        marginTop: space.md,
        color: colors.textMuted,
    },

    intro: {
        ...type.body,
        fontSize: 17,
        lineHeight: 26,
        color: colors.text,
    },

    error: {
        ...type.body,
        color: colors.error,
    },
    
    kind: {
        ...type.label,
        color: colors.accent,
        marginBottom: space.xs + 2,
    },

    summary: {
        ...type.body,
        color: colors.textMuted,
        marginTop: space.md,
    },

    note: {
        marginTop: space.xxl + space.xs,
    },

    asked: {
        ...type.small,
        color: colors.textMuted,
        marginTop: space.sm,
    },

    pending: {
        marginTop: space.lg,
        paddingVertical: space.sm,
        paddingHorizontal: space.lg,
        borderRadius: 14,
        backgroundColor: colors.glow,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.md,
    },

    newTake: {
        gap: space.sm,
    },

    footnote: {
        ...type.small,
        color: colors.textMuted,
        textAlign: "center",
    },

    pendingText: {
        ...type.small,
        color: colors.text,
        flex: 1,
    },
});