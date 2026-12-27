import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { effectScope, nextTick, ref } from "vue";
import FC from "../../src/js/fc";
import { useFlightControllerStore } from "../../src/stores/fc";
import { useMotorsState } from "../../src/composables/motors/useMotorsState";
import { useMotorConfiguration } from "../../src/composables/motors/useMotorConfiguration";

describe("useMotorsState", () => {
    let fcStore;
    let motorsState;

    beforeEach(() => {
        setActivePinia(createPinia());
        FC.resetState();
        fcStore = useFlightControllerStore();
        FC.FEATURE_CONFIG.features = { isEnabled: vi.fn(() => false) };

        fcStore.mixerConfig.mixer = 1;
        fcStore.mixerConfig.reverseMotorDir = 0;
        fcStore.motorConfig.minthrottle = 1050;
        fcStore.motorConfig.maxthrottle = 2000;
        fcStore.motorConfig.mincommand = 1000;
        fcStore.motorConfig.motor_poles = 14;
        fcStore.motorConfig.use_dshot_telemetry = false;

        motorsState = useMotorsState();
        motorsState.initializeDefaults();
    });

    it("takes a default snapshot from the FC store", () => {
        expect(motorsState.defaultConfiguration.value.mixer).toBe(1);
        expect(motorsState.defaultConfiguration.value.minthrottle).toBe(1050);
        expect(motorsState.configHasChanged.value).toBe(false);
    });

    it("tracks changes and drops them when the value returns to the default", () => {
        motorsState.trackChange("mixer", 3);
        expect(motorsState.configChanges.value).toEqual({ mixer: 3 });
        expect(motorsState.configHasChanged.value).toBe(true);

        motorsState.trackChange("mixer", 1);
        expect(motorsState.configChanges.value).toEqual({});
        expect(motorsState.configHasChanged.value).toBe(false);
    });

    it("syncDefaults updates defaults and only drops matching pending changes", () => {
        motorsState.trackChange("minthrottle", 1100);
        motorsState.trackChange("mixer", 3);

        motorsState.syncDefaults({ minthrottle: 1100, mixer: 4, unknown: 9 });

        expect(motorsState.defaultConfiguration.value.minthrottle).toBe(1100);
        expect(motorsState.defaultConfiguration.value.mixer).toBe(4);
        expect("unknown" in motorsState.defaultConfiguration.value).toBe(false);
        expect(motorsState.configChanges.value).toEqual({ mixer: 3 });
        expect(motorsState.configHasChanged.value).toBe(true);
    });

    it("discardChanges only drops the requested keys", () => {
        motorsState.trackChange("minthrottle", 1100);
        motorsState.trackChange("mixer", 3);
        motorsState.trackChange("reverseMotorSwitch", 1);

        motorsState.discardChanges(["mixer", "reverseMotorSwitch"]);

        expect(motorsState.configChanges.value).toEqual({ minthrottle: 1100 });
        expect(motorsState.configHasChanged.value).toBe(true);
    });
});

describe("useMotorConfiguration change tracking", () => {
    let scope;
    let fcStore;
    let motorsState;
    let stopMotorTesting;
    let motorsTestingEnabled;

    beforeEach(() => {
        setActivePinia(createPinia());
        FC.resetState();
        fcStore = useFlightControllerStore();
        FC.FEATURE_CONFIG.features = { isEnabled: vi.fn(() => false) };
        fcStore.mixerConfig.mixer = 1;

        motorsState = useMotorsState();
        motorsState.initializeDefaults();
        motorsTestingEnabled = ref(false);
        stopMotorTesting = vi.fn();

        scope = effectScope();
        scope.run(() => {
            const { setupConfigWatchers } = useMotorConfiguration(motorsState, motorsTestingEnabled, stopMotorTesting);
            setupConfigWatchers();
        });
    });

    afterEach(() => {
        scope.stop();
    });

    it("tracks FC changes and stops motor testing", async () => {
        motorsTestingEnabled.value = true;
        fcStore.mixerConfig.mixer = 3;

        await nextTick();

        expect(motorsState.configChanges.value).toEqual({ mixer: 3 });
        expect(stopMotorTesting).toHaveBeenCalledTimes(1);
    });

    it("ignores FC updates while change tracking is suspended", async () => {
        motorsState.trackChange("minthrottle", 1100);
        motorsTestingEnabled.value = true;
        motorsState.suspendChangeTracking.value = true;

        fcStore.mixerConfig.mixer = 3;
        await nextTick();

        expect(motorsState.configChanges.value).toEqual({ minthrottle: 1100 });
        expect(stopMotorTesting).not.toHaveBeenCalled();

        motorsState.suspendChangeTracking.value = false;
        await nextTick();
        expect(motorsState.configChanges.value).toEqual({ minthrottle: 1100 });
    });
});
