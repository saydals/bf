import { ref, onUnmounted } from "vue";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import { mspHelper } from "@/js/msp/MSPHelper";
import { useFlightControllerStore } from "@/stores/fc";

const POLL_INTERVAL_MS = 250;

export interface AccTrimValues {
    pitch: number;
    roll: number;
}

/**
 * Polls MSP_ACC_TRIM to reflect live in-flight/bench RC adjustment changes
 * in real time, and persists acc_trim_pitch / acc_trim_roll directly to EEPROM.
 */
export function useAccTrimLive(onExternalChange: (values: AccTrimValues) => void) {
    const fcStore = useFlightControllerStore();
    const savingAccTrim = ref(false);

    let timer: ReturnType<typeof setInterval> | null = null;
    let inFlight = false;
    let disposed = false;
    let lastFcPitch: number | null = null;
    let lastFcRoll: number | null = null;

    function syncBaseline(pitch: number, roll: number) {
        lastFcPitch = pitch;
        lastFcRoll = roll;
    }

    async function pollOnce() {
        if (disposed || inFlight || savingAccTrim.value) {
            return;
        }
        inFlight = true;
        try {
            await MSP.promise(MSPCodes.MSP_ACC_TRIM);
            if (disposed) {
                return;
            }
            const pitch = Number(fcStore.config.accelerometerTrims?.[0] ?? 0);
            const roll = Number(fcStore.config.accelerometerTrims?.[1] ?? 0);
            if (Number.isNaN(pitch) || Number.isNaN(roll)) {
                return;
            }
            if (lastFcPitch !== null && lastFcRoll !== null && (pitch !== lastFcPitch || roll !== lastFcRoll)) {
                lastFcPitch = pitch;
                lastFcRoll = roll;
                onExternalChange({ pitch, roll });
            } else if (lastFcPitch === null || lastFcRoll === null) {
                lastFcPitch = pitch;
                lastFcRoll = roll;
            }
        } catch {
            // Ignore transient MSP timeout during reconnect/CLI busy
        } finally {
            inFlight = false;
        }
    }

    function startPolling() {
        if (timer !== null || disposed) {
            return;
        }
        timer = setInterval(pollOnce, POLL_INTERVAL_MS);
    }

    function stopPolling() {
        if (timer !== null) {
            clearInterval(timer);
            timer = null;
        }
    }

    async function saveAccTrims(pitch: number, roll: number) {
        if (savingAccTrim.value) {
            return;
        }
        savingAccTrim.value = true;
        try {
            fcStore.config.accelerometerTrims[0] = Math.trunc(pitch);
            fcStore.config.accelerometerTrims[1] = Math.trunc(roll);
            await MSP.promise(MSPCodes.MSP_SET_ACC_TRIM, mspHelper.crunch(MSPCodes.MSP_SET_ACC_TRIM));
            await new Promise<void>((resolve) => {
                mspHelper.writeConfiguration(false, () => resolve());
            });
            syncBaseline(Math.trunc(pitch), Math.trunc(roll));
        } finally {
            savingAccTrim.value = false;
        }
    }

    onUnmounted(() => {
        disposed = true;
        stopPolling();
    });

    return {
        savingAccTrim,
        syncBaseline,
        startPolling,
        stopPolling,
        saveAccTrims,
    };
}
