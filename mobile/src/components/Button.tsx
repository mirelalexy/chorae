import { colors, radius, type } from "@/theme";
import { Icon } from "phosphor-react-native";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
    title: string;
    onPress: () => void;
    loading?: boolean;
    disabled?: boolean;
    variant?: "primary" | "secondary" | "danger";
    icon?: Icon;
}

export function Button({ title, onPress, loading = false, disabled = false, variant = "primary", icon: ButtonIcon }: Props) {
    const secondary = variant !== "primary"; // danger is a secondary button in red
    const danger = variant === "danger";
    const inactive = disabled || loading;

    return (
        <Pressable
            onPress={onPress}
            disabled={inactive}
            accessibilityRole="button"
            accessibilityState={{ disabled: inactive, busy: loading }}
            style={({ pressed }) => [
                styles.button,
                secondary && styles.secondary,
                danger && styles.danger,
                disabled && styles.disabled,
                pressed && !inactive && styles.pressed,
            ]}
        >
            {loading ? (
                <ActivityIndicator color={secondary ? colors.text : colors.textOnAccent} />
            ) : (
                <View style={styles.content}>
                    {ButtonIcon ? (
                        <ButtonIcon
                            color={danger ? colors.error : secondary ? colors.text : colors.textOnAccent}
                            size={20}
                            weight="bold"
                        />
                    ) : null}
                    <Text style={[styles.text, secondary && styles.secondaryText, danger && styles.dangerText]}>{title}</Text>
                </View>
            )}

        </Pressable>
    );
}

const styles = StyleSheet.create({
    content: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
    },

    button: {
        height: 56,
        borderRadius: radius.button,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
    },

    secondary: {
        backgroundColor: "transparent",
        borderWidth: 1,
        borderColor: colors.line,
    },

    secondaryText: {
        color: colors.text,
    },

    danger: {
        borderColor: colors.error,
    },

    dangerText: {
        color: colors.error,
    },

    pressed: {
        opacity: 0.8,
    },

    disabled: {
        opacity: 0.4,
    },

    text: {
        ...type.button,
        color: colors.textOnAccent,
    },
});
