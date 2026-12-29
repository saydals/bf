import { computed, ref } from "vue";
import { useConnectionStore } from "@/stores/connection";
import FC from "@/js/fc";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import { gui_log } from "@/js/gui_log";
import { i18n } from "@/js/localization";

export const Y3_AIRPLANE_PROFILE_INDEX = 0; // PID Profile 1
export const Y3_TRICOPTER_PROFILE_INDEX = 3; // PID Profile 4

export function useY3ModeSwitch() {
    const connectionStore = useConnectionStore();
    const switching = ref(false);

    const isY3Vtol = computed(
        () => connectionStore.connectionValid && FC.CONFIG.apiVersion === "1.46.0" && FC.CONFIG.numProfiles === 6,
    );

    const currentProfile = computed(() => FC.CONFIG.profile ?? 0);
    const isTricopter = computed(() => currentProfile.value >= Y3_TRICOPTER_PROFILE_INDEX);
    const isAirplane = computed(() => !isTricopter.value);

    async function switchToProfile(targetProfile) {
        if (!isY3Vtol.value || switching.value || currentProfile.value === targetProfile) {
            return;
        }
        switching.value = true;
        try {
            await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [targetProfile]);
            FC.CONFIG.profile = targetProfile;
            await MSP.promise(MSPCodes.MSP_MIXER_CONFIG);
            await MSP.promise(MSPCodes.MSP_MOTOR_CONFIG);
            await MSP.promise(MSPCodes.MSP_EEPROM_WRITE);
            const modeLabel = i18n.getMessage(
                targetProfile >= Y3_TRICOPTER_PROFILE_INDEX ? "y3ModeTricopter" : "y3ModeAirplane",
            );
            gui_log(`${modeLabel} (PID ${targetProfile + 1})`);
        } catch (error) {
            console.error("[Y3ModeSwitch] Failed to switch profile:", error);
        } finally {
            switching.value = false;
        }
    }

    return {
        isY3Vtol,
        isAirplane,
        isTricopter,
        switching,
        selectAirplaneMode: () => switchToProfile(Y3_AIRPLANE_PROFILE_INDEX),
        selectTricopterMode: () => switchToProfile(Y3_TRICOPTER_PROFILE_INDEX),
    };
}
