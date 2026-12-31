import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MSP from "@/js/msp";
import { useY3ModeSwitch } from "@/composables/useY3ModeSwitch";
import { useConnectionStore } from "@/stores/connection";
import { useFlightControllerStore } from "@/stores/fc";

describe("useY3ModeSwitch", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        setActivePinia(createPinia());
        const connection = useConnectionStore();
        connection.connectionValid = true;
        const fc = useFlightControllerStore();
        fc.config.apiVersion = "1.46.0";
        fc.config.numProfiles = 6;
        fc.config.profile = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("releases the switching lock when an MSP reply never arrives", async () => {
        vi.spyOn(MSP, "promise").mockImplementation(() => new Promise(() => {}));
        const { selectTricopterMode, switching } = useY3ModeSwitch();

        const pending = selectTricopterMode();
        expect(switching.value).toBe(true);

        await vi.advanceTimersByTimeAsync(3500);
        await pending;

        expect(switching.value).toBe(false);
    });
});
