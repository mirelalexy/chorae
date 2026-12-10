import { StyleSheet, Text, View } from "react-native";
import { StarFourIcon } from "@/components/icons";
import { colors, space, type } from "@/theme";
import { greeting, whatAreWeMaking } from "@/utils/format";

type Props = {
    name: string;
};

// Rae's greeting at the top of Home.
export function RaeHello({ name }: Props) {
    return (
        <View style={styles.row}>
            <View style={styles.rae} aria-hidden>
                <StarFourIcon color={colors.textOnAccent} size={18} weight="fill" />
            </View>

            <View style={styles.words}>
                <Text style={styles.label}>Rae</Text>
                <Text style={styles.title} accessibilityRole="header">
                    {greeting()}, {name}. {whatAreWeMaking()}
                </Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: space.md,
    },

    rae: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
        boxShadow: `0 0 22px ${colors.glow}`,
    },

    words: {
        flex: 1,
        gap: space.xs,
    },

    label: {
        ...type.label,
        color: colors.accent,
    },

    title: {
        ...type.title,
        color: colors.text,
    },
});
