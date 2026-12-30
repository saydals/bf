import { onScopeDispose, watch } from "vue";
import CONFIGURATOR from "@/js/data_storage";
import GUI from "@/js/gui";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import { useFlightControllerStore } from "@/stores/fc";

type Refresh = (context: { profileIndex: number; isActive: () => boolean }) => Promise<boolean>;

function isInvalidMspResponse(response: { crcError?: boolean } | undefined): boolean {
    if (CONFIGURATOR.virtualMode) {
        return false;
    }
    return !response || Boolean(response.crcError);
}

// y3vtol changes mixer when the active PID profile crosses aircraft types.
export function useProfileChangePolling(intervalName: string, refresh: Refresh, refreshOnStart = false) {
    const fcStore = useFlightControllerStore();
    let session: symbol | undefined;

    function start() {
        if (session) return;
        const token = Symbol(intervalName);
        session = token;
        const isActive = () => session === token;
        let syncedProfile = refreshOnStart ? undefined : fcStore.config.profile;
        let busy = false;

        function poll() {
            if (!isActive() || busy) return;
            busy = true;
            MSP.send_message(MSPCodes.MSP_STATUS, false, false, async (response, error) => {
                try {
                    if (!isActive() || error || isInvalidMspResponse(response)) return;
                    const profileIndex = fcStore.config.profile;
                    if (profileIndex === syncedProfile) return;

                    // Retry even if the FC switches back during a partial refresh.
                    syncedProfile = undefined;
                    if (await refresh({ profileIndex, isActive })) {
                        syncedProfile = profileIndex;
                    }
                } catch (err) {
                    if (isActive()) console.error(`[${intervalName}] Profile refresh failed:`, err);
                } finally {
                    busy = false;
                }
            });
        }

        GUI.interval_add(intervalName, poll, 250, true);
    }

    function stop() {
        if (!session) return;
        session = undefined;
        GUI.interval_remove(intervalName);
    }

    onScopeDispose(stop);
    return { start, stop, isActive: () => !!session };
}

export function useAircraftModelSync(
    intervalName: string,
    setMixer: (mixer: number, profileIndex?: number) => void,
) {
    const fcStore = useFlightControllerStore();
    const polling = useProfileChangePolling(
        intervalName,
        async ({ profileIndex, isActive }) => {
            const response = await MSP.promise(MSPCodes.MSP_MIXER_CONFIG);
            if (!isActive() || isInvalidMspResponse(response)) return false;
            setMixer(fcStore.mixerConfig.mixer, profileIndex);
            return true;
        },
        true,
    );

    // React immediately when the top Y3 mode switch (or any other UI action)
    // updates the active profile or mixer in the store, without waiting for
    // the 250ms MSP_STATUS polling cycle.
    const stopWatch = watch(
        () => [fcStore.config.profile, fcStore.mixerConfig.mixer] as const,
        ([profileIndex, mixer]) => {
            if (!polling.isActive()) return;
            setMixer(mixer, profileIndex);
        },
    );

    onScopeDispose(stopWatch);
    return polling;
}
