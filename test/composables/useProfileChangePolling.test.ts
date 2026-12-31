import { createPinia, setActivePinia } from "pinia";
import { effectScope, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CONFIGURATOR from "@/js/data_storage";
import FC from "@/js/fc";
import GUI from "@/js/gui";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import { useAircraftModelSync } from "@/composables/useProfileChangePolling";

describe("useAircraftModelSync", () => {
    const originalVirtualMode = CONFIGURATOR.virtualMode;
    let originalProfile: number;
    let originalMixer: number;

    beforeEach(() => {
        setActivePinia(createPinia());
        FC.resetState();
        originalProfile = FC.CONFIG.profile;
        originalMixer = FC.MIXER_CONFIG.mixer;
        CONFIGURATOR.virtualMode = false;
        FC.CONFIG.profile = 0;
        FC.MIXER_CONFIG.mixer = 14;
    });

    afterEach(() => {
        GUI.interval_kill_all();
        vi.restoreAllMocks();
        CONFIGURATOR.virtualMode = originalVirtualMode;
        FC.CONFIG.profile = originalProfile;
        FC.MIXER_CONFIG.mixer = originalMixer;
    });

    it("syncs immediately on profile/mixer changes in virtual mode even when MSP returns undefined", async () => {
        CONFIGURATOR.virtualMode = true;
        vi.spyOn(MSP, "send_message").mockImplementation((_code, _data, _sent, cb) => {
            cb?.();
            return false;
        });
        vi.spyOn(MSP, "promise").mockResolvedValue(undefined);

        const setMixer = vi.fn();
        const scope = effectScope();
        const sync = scope.run(() => useAircraftModelSync("test_virtual_model_sync", setMixer));

        sync.start();
        await Promise.resolve();
        expect(setMixer).toHaveBeenCalledWith(14, 0);

        setMixer.mockClear();

        // Simulate top Airplane -> Tricopter toggle updating store directly
        FC.CONFIG.profile = 3;
        FC.MIXER_CONFIG.mixer = 1;
        await nextTick();

        expect(setMixer).toHaveBeenCalledWith(1, 3);

        // Simulate Tricopter -> Airplane toggle
        setMixer.mockClear();
        FC.CONFIG.profile = 0;
        FC.MIXER_CONFIG.mixer = 14;
        await nextTick();

        expect(setMixer).toHaveBeenCalledWith(14, 0);

        scope.stop();
    });

    it("ignores crcError responses in hardware mode while still reacting to store profile switches", async () => {
        CONFIGURATOR.virtualMode = false;
        vi.spyOn(MSP, "send_message").mockImplementation((code, _data, _sent, cb) => {
            if (code === MSPCodes.MSP_STATUS) {
                cb?.({ crcError: true });
            }
            return true;
        });
        vi.spyOn(MSP, "promise").mockResolvedValue({ crcError: false });

        const setMixer = vi.fn();
        const scope = effectScope();
        const sync = scope.run(() => useAircraftModelSync("test_hw_model_sync", setMixer));

        sync.start();
        await Promise.resolve();
        expect(setMixer).not.toHaveBeenCalled();

        // Top mode switch sets profile directly after MSP_SELECT_SETTING
        FC.CONFIG.profile = 3;
        await nextTick();
        expect(setMixer).toHaveBeenCalledWith(14, 3);

        scope.stop();
    });
});
