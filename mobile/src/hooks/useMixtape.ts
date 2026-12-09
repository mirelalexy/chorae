import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { getMixtape, type Mixtape } from "@/api/mixtapes";

// The current take, or a specific take if a version number is provided.
export function useMixtape(id: string, version?: number) {
    const [tape, setTape] = useState<Mixtape | null>(null);
    const [error, setError] = useState<string | null>(null);

    useFocusEffect(
        useCallback(() => {
            let current = true;

            getMixtape(id, version)
                .then((found) => {
                    if (!current) return;
                    setTape(found);
                    setError(null);
                })
                .catch((err) => 
                    current && setError(
                        err instanceof Error ? err.message : "Couldn't load this tape."
                    )
                );

            return () => {
                current = false;
            };
        }, [id, version]),
    );

    return { tape, error, loading: tape === null && error === null };
}
