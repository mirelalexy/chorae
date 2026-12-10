import { Pressable, StyleSheet, Text, View } from "react-native";
import { XIcon } from "@/components/icons";
import { colors, radius, space, type } from "@/theme";

type Props = {
    onPress: () => void;
    onDismiss: () => void;
};

// A nudge to write Rae a note, until there is one or the user closes it.
export function NoteCard({ onPress, onDismiss }: Props) {
    return (
        <View style={styles.card}>
            <Pressable
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel="Write Rae a note. Tell her what you're into lately."
                style={({ pressed }) => [styles.body, pressed && styles.pressed]}
            >
                <Text style={styles.title}>Write Rae a note</Text>
                <Text style={styles.text}>Tell her what you're into lately.</Text>
            </Pressable>

            <Pressable
                onPress={onDismiss}
                accessibilityRole="button"
                accessibilityLabel="Hide this"
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
            >
                <XIcon color={colors.textMuted} size={16} />
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        flexDirection: "row",
        alignItems: "center",
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: colors.line,
        borderRadius: radius.card,
        paddingLeft: space.lg,
        paddingRight: space.xs,
    },

    body: {
        flex: 1,
        paddingVertical: space.md,
        gap: 2,
    },

    pressed: {
        opacity: 0.7,
    },

    title: {
        ...type.bodyMedium,
        fontSize: 15,
        lineHeight: 20,
        color: colors.text,
    },

    text: {
        ...type.small,
        color: colors.textMuted,
    },

    close: {
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
    },
});
