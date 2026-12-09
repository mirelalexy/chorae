import { useState } from "react";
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
import { deleteTake, restoreTake } from "@/api/mixtapes";
import { confirm } from "@/utils/confirm";

export default function MixtapePage() {
    // ?version=2 opens take 2. Without it, the current take.
    const { id, version } = useLocalSearchParams<{ id: string; version?: string }>();
    const insets = useSafeAreaInsets();
    const { tape, error, loading } = useMixtape(id, version ? Number(version) : undefined);
    
    const [busy, setBusy] = useState<"restoring" | "deleting" | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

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

    // Looking at an older take: it can be restored or deleted, but not edited or changed.
    const older = !tape.isCurrent;
    const newSongs = new Set(tape.newSongs);

    const openTakes = () => router.push({ 
        pathname: "/mixtapes/takes/[id]", 
        params: { id: tape.id },
    });

    async function restore() {
        if (!tape || busy) return;

        setBusy("restoring");
        setActionError(null);

        try {
            await restoreTake(tape.id, tape.version);
            // Show the tape as it is now, with this take as the current one.
            router.replace({ 
                pathname: "/mixtapes/[id]", 
                params: { id: tape.id },
            });
        } catch (err) {
            setActionError(err instanceof Error ? err.message : "Couldn't restore this take.");
            setBusy(null);
        }
    }

    async function remove() {
        if (!tape || busy) return;

        const sure = await confirm(`Delete take ${tape.version}?`, "Its songs and notes will be gone. Your other takes stay.", "Delete");
        if (!sure) return;

        setBusy("deleting");
        setActionError(null);

        try {
            await deleteTake(tape.id, tape.version);
            router.back();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : "Couldn't delete this take.");
            setBusy(null);
        }
    }

    return (
        <ScrollView
            style={styles.page}
            contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
        >
            <TapeCover 
                covers={coversOf(tape)} 
                coverUrl={tape.coverUrl}
                onEdit={older ? undefined : () => router.push({
                    pathname: "/mixtapes/edit/[id]",
                    params: { id: tape.id },
                })}
            />

            <View style={styles.body}>
                <Text style={styles.kind}>
                    {KIND[tape.origin]}
                    {tape.versionCount > 1 ? ` · Take ${tape.version}` : ""}
                    {tape.basedOn ? ` · from take ${tape.basedOn}` : ""}
                </Text>
                <Text style={styles.title} accessibilityRole="header">
                    {tape.title}
                </Text>

                <Text style={styles.meta}>
                    {tracks.length} {tracks.length === 1 ? "song" : "songs"} · {duration(totalMs)} · {tape.sides.length} {tape.sides.length > 1 ? "sides" : "side"}
                </Text>

                {tape.versionCount > 1 ? (
                    <TextButton title={`All ${tape.versionCount} takes`} onPress={openTakes} />
                ) : null}

                {older ? (
                    <View style={styles.viewing}>
                        <Text style={styles.viewingText}>
                            You're looking at take {tape.version}. Your current take is still saved.
                        </Text>
                        <Button title={`Restore take ${tape.version}`} onPress={restore} loading={busy === "restoring"} disabled={busy === "deleting"} />
                        {actionError && busy === null ? <Text style={styles.actionError}>{actionError}</Text> : null}
                    </View>
                ) : null}

                <Text style={styles.summary}>{tape.summary}</Text>

                {tape.feedback && (
                    <Text style={styles.asked}>{`You asked: “${tape.feedback}”`}</Text>
                )}

                {(tape.pendingJobId && !older) ?? (
                    <View style={styles.pending}>
                        <Text style={styles.pendingText}>
                            Rae is making a new take of this tape.
                        </Text>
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

                <Section 
                    title="Tracks" 
                    subtitle={
                        newSongs.size > 0
                            ? `Open a side, then tap a song to read why it's here. ${newSongs.size} ${newSongs.size === 1 ? "song is" : "songs are"} new since take ${tape.basedOn}.`
                            : "Open a side, then tap a song to read why it's here."
                    }
                >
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
                                newSongs={newSongs}
                            />
                        );
                    })}
                </Section>

                {older ? (
                    <View style={styles.newTake}>
                        {actionError ??
                            <Text style={styles.actionError}>{actionError}</Text>
                        }

                        <Button 
                            title="Delete this take" 
                            variant="danger" 
                            onPress={remove} 
                            loading={busy === "deleting"} 
                            disabled={busy === "restoring"} 
                        />
                    </View>
                ) : tape.pendingJobId ? null : (
                    <Section
                        title="Not quite right?"
                        subtitle="Tell me what to change and I'll make another take. More rock? Something calmer? Just say."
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
                            <Text style={styles.footnote}>
                                This take stays saved, and you can restore it any time.
                            </Text>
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

    viewing: {
        gap: space.md,
        padding: space.lg,
        marginTop: space.sm,
        borderRadius: 18,
        backgroundColor: colors.glow,
    },

    viewingText: {
        ...type.body,
        color: colors.text,
    },

    actionError: {
        ...type.small,
        color: colors.error,
        textAlign: "center",
    },
});