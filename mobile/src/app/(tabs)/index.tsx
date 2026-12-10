import { colors, space, type } from "@/theme";
import { Text, View, StyleSheet, Pressable } from "react-native";
import { Wordmark } from "@/components/Wordmark";
import { Button } from "@/components/Button";
import { useAuth } from "@/auth/AuthProvider";
import { Screen } from "@/components/Screen";
import { greeting } from "@/utils/format";
import { useHome } from "@/hooks/useHome";
import { MOMENT_EXAMPLES } from "@/content/momentExamples";
import { useEffect, useState } from "react";
import { getSaved, save } from "@/utils/storage";
import { TAB_BAR_SPACE } from "@/components/TabBar";
import { router } from "expo-router";
import { Avatar } from "@/components/Avatar";
import { RaeHello } from "@/components/home/RaeHello";
import { MomentBox } from "@/components/home/MomentBox";
import { MixingCard } from "@/components/home/MixingCard";
import { RecentTapes } from "@/components/home/RecentTapes";
import { NoteCard } from "@/components/home/NoteCard";

const NOTE_CARD_HIDDEN = "chorae.home.noteCardHidden";

export default function Home() {
	const { user } = useAuth();
    const name = user?.displayName ?? "there";
    const home = useHome();

    // Show a different example each time Home opens, as a hint of what to write to Rae.
    const [placeholder] = useState(() => {
        const index = Math.floor(Math.random() * MOMENT_EXAMPLES.length);
        const example = MOMENT_EXAMPLES[index];
        return example ? `${example.label}...` : "Hear me out. What if we...";
    })

    // Starts hidden so it doesn't flash.
    const [noteCardHidden, setNoteCardHidden] = useState(true);

    useEffect(() => {
        getSaved(NOTE_CARD_HIDDEN)
            .then((value) => setNoteCardHidden(value === "yes"));
    }, []);

    function hideNoteCard() {
        setNoteCardHidden(true);
        save(NOTE_CARD_HIDDEN, "yes");
    }

  	return (
    	<Screen bottomSpace={TAB_BAR_SPACE}>
            <View style={styles.top}>
                <Wordmark size={25} />
                <Pressable
                    onPress={() => router.navigate("/profile")}
                    accessibilityRole="button"
                    accessibilityLabel="Your profile"
                    hitSlop={8}
                >
                    <Avatar name={name} url={home.avatarUrl} size={40} />
                </Pressable>
            </View>

            <RaeHello name={name} />

            <MomentBox
                today={home.today}
                placeholder={placeholder}
                onSubmit={(prompt) => router.push({ pathname: "/create", params: { prompt } })}
            />

            {home.job && (
                <MixingCard
                    job={home.job}
                    onPress={() => router.push({ pathname: "/jobs/[id]", params: { id: home.job!.id } })}
                />
            )}

            {home.recent && home.recent.length > 0 && (
                <RecentTapes
                    tapes={home.recent}
                    onOpen={(id) => router.push({ pathname: "/mixtapes/[id]", params: { id } })}
                    onSeeAll={() => router.navigate("/tapes")}
                />
            )}

            {home.hasNote === false && !noteCardHidden && (
                <NoteCard
                    onPress={() => router.push("/settings/rae")}
                    onDismiss={hideNoteCard}
                />
            )}
        </Screen>
  	);
}

const styles = StyleSheet.create({
    top: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: space.xs,
    },
});