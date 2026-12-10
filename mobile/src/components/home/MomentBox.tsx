import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { Today } from "@/api/mixtapes";
import { MAX_PROMPT } from "@/components/create/MomentStep";
import { ArrowRightIcon } from "@/components/icons";
import { colors, fonts, radius, space, type } from "@/theme";
import { tapesAvailability } from "@/utils/format";

type Props = {
    today: Today | null;
    placeholder: string;
    onSubmit: (moment: string) => void;
};

// Where a new tape starts: the moment, written right on Home.
export function MomentBox({ today, placeholder, onSubmit }: Props) {
    const [moment, setMoment] = useState("");

    const availability = today ? tapesAvailability(today) : null;
    const noneLeft = today !== null && today.used >= today.limit;
    const canSend = !noneLeft && moment.trim().length > 0;

    function send() {
        if (!canSend) return;
        onSubmit(moment.trim());
        setMoment("");
    }

    return (
        <View style={[styles.box, noneLeft && styles.boxDisabled]}>
            <TextInput
                accessibilityLabel="Your moment"
                multiline
                maxLength={MAX_PROMPT}
                editable={!noneLeft}
                placeholder={noneLeft ? "That's all your tapes for now." : placeholder}
                placeholderTextColor={colors.placeholder}
                value={moment}
                onChangeText={setMoment}
                style={styles.input}
            />

            <View style={styles.footer}>
                <Text style={styles.left} numberOfLines={1}>
                    {noneLeft ? availability?.detail ?? availability?.label : availability?.label ?? " "}
                </Text>

                <Pressable
                    onPress={send}
                    disabled={!canSend}
                    accessibilityRole="button"
                    accessibilityLabel="Next: pick songs"
                    accessibilityState={{ disabled: !canSend }}
                    hitSlop={6}
                    style={({ pressed }) => [
                        styles.send,
                        !canSend && styles.sendDisabled,
                        pressed && styles.pressed,
                    ]}
                >
                    <ArrowRightIcon
                        color={canSend ? colors.textOnAccent : colors.textMuted}
                        size={20}
                        weight="bold"
                    />
                </Pressable>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    box: {
        backgroundColor: colors.field,
        borderRadius: radius.card,
        borderWidth: 1,
        borderColor: colors.line,
        paddingTop: space.md,
        paddingBottom: space.md,
        paddingLeft: space.lg,
        paddingRight: space.md,
        gap: space.sm,
    },

    boxDisabled: {
        boxShadow: "none",
    },

    input: {
        fontFamily: fonts.regular,
        fontSize: 17,
        lineHeight: 24,
        color: colors.text,
        minHeight: 48,
        maxHeight: 144,
        padding: 0,
        textAlignVertical: "top", // Android starts multiline text in the middle otherwise
    },

    footer: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.md,
    },

    left: {
        ...type.small,
        color: colors.textMuted,
        flex: 1,
    },

    send: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
    },

    sendDisabled: {
        backgroundColor: colors.line,
    },

    pressed: {
        opacity: 0.8,
    },
});
