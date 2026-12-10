import { StyleSheet, Text } from "react-native";
import { useAuth } from "@/auth/AuthProvider";
import { PageHeader } from "@/components/PageHeader";
import { Screen } from "@/components/Screen";
import { colors, space, type } from "@/theme";
import { router } from "expo-router";
import { SettingsRow } from "@/components/settings/SettingsRow";
import { ICON_INSET, SettingsGroup } from "@/components/settings/SettingsGroup";
import { DevicesIcon, EnvelopeIcon, LockKeyIcon, TrashIcon } from "@/components/icons";
import { useState } from "react";
import { logOutEverywhere } from "@/api/account";
import { confirm } from "@/utils/confirm";

export default function Account() {
    const { user, forgetLogin } = useAuth();
    
    const [loggingOut, setLoggingOut] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function logOutAll() {
        if (loggingOut) return;

        const sure = await confirm(
            "Log out everywhere?",
            "You'll be signed out on all devices, including this one.",
            "Log out",
        );
        if (!sure) return;

        setLoggingOut(true);
        setError(null);

        try {
            await logOutEverywhere();
            await forgetLogin();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't log you out.");
            setLoggingOut(false);
        }
    }

    return (
        <Screen>
            <PageHeader title="Account" />

            <SettingsGroup title="Account details" inset={ICON_INSET}>
                <SettingsRow
                    icon={EnvelopeIcon}
                    title="Email address"
                    subtitle={user?.email}
                    onPress={() => router.push("/settings/account/email")}
                />
                <SettingsRow
                    icon={LockKeyIcon}
                    title="Change password"
                    onPress={() => router.push("/settings/account/password")}
                />
            </SettingsGroup>

            <SettingsGroup title="Security" inset={ICON_INSET}>
                <SettingsRow
                    icon={DevicesIcon}
                    title="Log out everywhere"
                    subtitle="End every active session, including this one."
                    onPress={logOutAll}
                    busy={loggingOut}
                    chevron={false}
                />
            </SettingsGroup>

            {error && <Text style={styles.error}>{error}</Text>}

            <SettingsGroup title="Danger zone" inset={ICON_INSET}>
                <SettingsRow
                    icon={TrashIcon}
                    title="Delete account"
                    subtitle="Permanently delete your account and data."
                    danger
                    onPress={() => router.push("/settings/account/delete")}
                />
            </SettingsGroup>

        </Screen>
    );
}

const styles = StyleSheet.create({
    account: {
        gap: space.xs,
        marginTop: space.lg,
    },

    label: {
        ...type.label,
        color: colors.textMuted,
    },

    email: {
        ...type.bodyMedium,
        color: colors.text,
    },

    footer: {
        marginTop: "auto",
    },

    error: {
        ...type.small,
        color: colors.error,
    },
});
