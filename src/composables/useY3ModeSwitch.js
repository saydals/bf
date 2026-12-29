import { computed, ref } from "vue";
import { useConnectionStore } from "@/stores/connection";
import { useFlightControllerStore } from "@/stores/fc";
import GUI from "@/js/gui";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import { gui_log } from "@/js/gui_log";
import { i18n } from "@/js/localization";
import { reloadCurrentTab } from "@/js/tab_switch";

export const Y3_AIRPLANE_PROFILE_INDEX = 0; // PID Profile 1
export const Y3_TRICOPTER_PROFILE_INDEX = 3; // PID Profile 4

// Tabs that already handle PID/mixer changes in-place via useProfileChangePolling,
// useAircraftModelSync, or profile watchers. Skipping full tab remount preserves
// smooth y3vtol.glb transition animations on the 3D model viewers.
const LIVE_SYNCED_TABS = new Set(["setup", "sensors", "receiver", "pid_tuning", "motors", "servos"]);

// Track the last aircraft mode we reloaded for so we don't double-reload
// when switchToProfile() and the reactive watcher both observe the same transition.
let syncedTricopterMode = null;

function reloadIfNeeded() {
    if (LIVE_SYNCED_TABS.has(GUI.active_tab)) {
        return;
    }
    reloadCurrentTab();
}

export function useY3ModeSwitch() {
    const connectionStore = useConnectionStore();
    const fcStore = useFlightControllerStore();
    const switching = ref(false);

    const isY3Vtol = computed(
        () =>
            connectionStore.connectionValid &&
            fcStore.config.apiVersion === "1.46.0" &&
            fcStore.config.numProfiles === 6,
    );

    const currentProfile = computed(() => fcStore.config.profile ?? 0);
    const isTricopter = computed(() => currentProfile.value >= Y3_TRICOPTER_PROFILE_INDEX);
    const isAirplane = computed(() => !isTricopter.value);

    async function switchToProfile(targetProfile) {
        if (!isY3Vtol.value || switching.value || currentProfile.value === targetProfile) {
            return;
        }
        switching.value = true;
        try {
            await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [targetProfile]);
            fcStore.config.profile = targetProfile;
            await MSP.promise(MSPCodes.MSP_MIXER_CONFIG);
            await MSP.promise(MSPCodes.MSP_MOTOR_CONFIG);
            await MSP.promise(MSPCodes.MSP_EEPROM_WRITE);

            syncedTricopterMode = targetProfile >= Y3_TRICOPTER_PROFILE_INDEX;

            const modeLabel = i18n.getMessage(syncedTricopterMode ? "y3ModeTricopter" : "y3ModeAirplane");
            gui_log(`${modeLabel} (PID ${targetProfile + 1})`);

            reloadIfNeeded();
        } catch (error) {
            console.error("[Y3ModeSwitch] Failed to switch profile:", error);
        } finally {
            switching.value = false;
        }
    }

    async function syncExternalProfileSwitch(tricopterMode) {
        if (!isY3Vtol.value || switching.value || syncedTricopterMode === tricopterMode) {
            return;
        }
        syncedTricopterMode = tricopterMode;
        try {
            await MSP.promise(MSPCodes.MSP_MIXER_CONFIG);
        } catch {
            // Best-effort mixer refresh before remounting the active tab
        }
        reloadIfNeeded();
    }

    function resetSyncedMode(tricopterMode) {
        syncedTricopterMode = tricopterMode;
    }

    return {
        isY3Vtol,
        isAirplane,
        isTricopter,
        switching,
        selectAirplaneMode: () => switchToProfile(Y3_AIRPLANE_PROFILE_INDEX),
        selectTricopterMode: () => switchToProfile(Y3_TRICOPTER_PROFILE_INDEX),
        syncExternalProfileSwitch,
        resetSyncedMode,
    };
}
