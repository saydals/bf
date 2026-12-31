import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { effectScope } from "vue";
import FC from "../../src/js/fc";
import GUI from "../../src/js/gui";
import MSP from "../../src/js/msp";
import MSPCodes from "../../src/js/msp/MSPCodes";
import { useFlightControllerStore } from "../../src/stores/fc";
import { useAircraftModelSync, useProfileChangePolling } from "../../src/composables/useProfileChangePolling";

const flushMicrotasks = async () => {
    for (let i = 0; i < 4; i += 1) {
        await Promise.resolve();
    }
};

describe("useProfileChangePolling", () => {
    let scope;
    let fcStore;
    let poll;
    let lastStatusCallback;

    beforeEach(() => {
        setActivePinia(createPinia());
        FC.resetState();
        fcStore = useFlightControllerStore();
        lastStatusCallback = null;

        vi.spyOn(GUI, "interval_add").mockImplementation((name, code, interval, first) => {
            poll = code;
            if (first) {
                code();
            }
            return { name, code, interval };
        });
        vi.spyOn(GUI, "interval_remove").mockImplementation(() => true);
        vi.spyOn(MSP, "send_message").mockImplementation((code, data, callbackSent, callbackMsp) => {
            if (code === MSPCodes.MSP_STATUS) {
                lastStatusCallback = callbackMsp;
                return true;
            }
            return true;
        });

        scope = effectScope();
    });

    afterEach(() => {
        scope.stop();
        vi.restoreAllMocks();
    });

    const startPolling = (onChange, name = "test_profile_poll") => {
        let polling;
        scope.run(() => {
            polling = useProfileChangePolling(name, onChange);
        });
        polling.start();
        return polling;
    };

    it.each(["setup", "receiver"])("updates the %s preview in both directions from MSP mixer replies", async (tab) => {
        const setMixer = vi.fn();
        const request = vi.spyOn(MSP, "promise").mockImplementation(async () => {
            fcStore.mixerConfig.mixer = fcStore.config.profile < 3 ? 14 : 1;
            return { crcError: false };
        });
        scope.run(() => useAircraftModelSync(`${tab}_profile_pull`, setMixer).start());
        for (const profile of [0, 0, 3, 3, 0]) {
            fcStore.config.profile = profile;
            await lastStatusCallback({ crcError: false });
            poll();
        }
        expect(request).toHaveBeenCalledWith(MSPCodes.MSP_MIXER_CONFIG);
        expect(setMixer.mock.calls).toEqual([
            [14, 0],
            [14, 0],
            [1, 3],
            [1, 3],
            [14, 0],
            [14, 0],
        ]);
        scope.stop();
        fcStore.config.profile = 3;
        await lastStatusCallback({ crcError: false });
        expect(request).toHaveBeenCalledTimes(3);
    });

    it("runs the callback when the FC profile changes and syncs once", async () => {
        const onChange = vi.fn().mockResolvedValue(true);
        const polling = startPolling(onChange);

        expect(GUI.interval_add).toHaveBeenCalledWith("test_profile_poll", expect.any(Function), 250, true);
        expect(MSP.send_message).toHaveBeenCalledTimes(1);
        expect(lastStatusCallback).toBeTypeOf("function");

        // Same profile as the baseline: no callback.
        lastStatusCallback({ crcError: false }, null);
        expect(onChange).not.toHaveBeenCalled();

        // Profile changes: next poll detects it and runs the callback.
        fcStore.config.profile = 3;
        poll();
        expect(MSP.send_message).toHaveBeenCalledTimes(2);
        lastStatusCallback({ crcError: false }, null);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange.mock.calls[0][0].profileIndex).toBe(3);
        expect(onChange.mock.calls[0][0].isActive()).toBe(true);

        // While the refresh is pending, no overlapping poll is sent.
        poll();
        expect(MSP.send_message).toHaveBeenCalledTimes(2);

        await flushMicrotasks();

        // Same profile now synced: no repeat callback.
        poll();
        lastStatusCallback({ crcError: false }, null);
        expect(onChange).toHaveBeenCalledTimes(1);

        // A later profile change triggers again.
        fcStore.config.profile = 4;
        poll();
        lastStatusCallback({ crcError: false }, null);
        expect(onChange).toHaveBeenCalledTimes(2);
        expect(polling.isActive()).toBe(true);
    });

    it("retries on the next poll when the refresh reports failure", async () => {
        const onChange = vi.fn().mockResolvedValue(false);
        startPolling(onChange);

        lastStatusCallback({ crcError: false }, null); // baseline profile 0

        fcStore.config.profile = 3;
        poll();
        lastStatusCallback({ crcError: false }, null);
        expect(onChange).toHaveBeenCalledTimes(1);
        await flushMicrotasks();

        // Profile was not marked synced, so the next poll tries again.
        poll();
        lastStatusCallback({ crcError: false }, null);
        expect(onChange).toHaveBeenCalledTimes(2);
    });

    it("ignores failed/CRC status responses", () => {
        const onChange = vi.fn().mockResolvedValue(true);
        startPolling(onChange);

        fcStore.config.profile = 3;
        lastStatusCallback({ crcError: true }, null);
        expect(onChange).not.toHaveBeenCalled();

        poll();
        lastStatusCallback(null, new Error("timeout"));
        expect(onChange).not.toHaveBeenCalled();

        poll();
        lastStatusCallback(null, null);
        expect(onChange).not.toHaveBeenCalled();
    });

    it("stops polling and ignores an in-flight refresh after stop", async () => {
        let resolveChange;
        const onChange = vi.fn(
            () =>
                new Promise((resolve) => {
                    resolveChange = resolve;
                }),
        );
        const polling = startPolling(onChange, "test_profile_stop");

        fcStore.config.profile = 3;
        poll();
        lastStatusCallback({ crcError: false }, null);
        expect(onChange).toHaveBeenCalledTimes(1);

        polling.stop();
        expect(GUI.interval_remove).toHaveBeenCalledWith("test_profile_stop");
        expect(polling.isActive()).toBe(false);

        resolveChange(true);
        await flushMicrotasks();

        // Restarting uses the current profile as the new baseline.
        polling.start();
        lastStatusCallback({ crcError: false }, null);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(polling.isActive()).toBe(true);
    });

    it("stops automatically when its scope is disposed", () => {
        const polling = startPolling(vi.fn().mockResolvedValue(true), "test_profile_scope");
        expect(polling.isActive()).toBe(true);

        scope.stop();

        expect(polling.isActive()).toBe(false);
        expect(GUI.interval_remove).toHaveBeenCalledWith("test_profile_scope");
    });
});
