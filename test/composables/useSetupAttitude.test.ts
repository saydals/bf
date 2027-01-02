import { createPinia, setActivePinia } from "pinia";
import { effectScope, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import FC from "@/js/fc";
import { useSetupAttitude } from "@/composables/useSetupAttitude";
import { useConnectionStore } from "@/stores/connection";
import { useFlightControllerStore } from "@/stores/fc";

describe("Setup attitude preview", () => {
    let scope: ReturnType<typeof effectScope>;
    beforeEach(() => {
        setActivePinia(createPinia());
        FC.resetState();
        scope = effectScope();
    });

    afterEach(() => {
        scope.stop();
        const connection = useConnectionStore();
        connection.connectionValid = false;
        connection.virtualMode = false;
    });

    it("starts centered and previews independent axes without writing sensor data", () => {
        const connection = useConnectionStore();
        connection.connectionValid = true;
        connection.virtualMode = true;
        const sensors = useFlightControllerStore().sensorData.kinematics;
        const original = [...sensors];
        const { attitude, preview } = scope.run(useSetupAttitude)!;
        expect(attitude.value).toEqual([0, 0, 0]);
        preview.value[0] = -45;
        preview.value[1] = 30;
        preview.value[2] = 120;
        expect(attitude.value).toEqual([-45, 30, 120]);
        expect(sensors).toEqual(original);
    });

    it("uses live angles on physical connections and clears the preview between sessions", async () => {
        const connection = useConnectionStore();
        connection.connectionValid = true;
        const { isVirtual, attitude, preview } = scope.run(useSetupAttitude)!;
        expect(isVirtual.value).toBe(false);
        expect(attitude.value).toBe(useFlightControllerStore().sensorData.kinematics);
        connection.virtualMode = true;
        await nextTick();
        preview.value[1] = 90;
        connection.connectionValid = false;
        await nextTick();
        expect(isVirtual.value).toBe(false);
        connection.connectionValid = true;
        expect(attitude.value).toEqual([0, 0, 0]);
    });

    it("applies accelerometer roll and pitch trims (0.1 deg) to live displayed angles", () => {
        const connection = useConnectionStore();
        connection.connectionValid = true;
        const fc = useFlightControllerStore();
        fc.sensorData.kinematics = [2, 5, 90];
        // accelerometerTrims = [pitch (0.1 deg), roll (0.1 deg)]
        fc.config.accelerometerTrims = [100, -50];
        const { attitude } = scope.run(useSetupAttitude)!;
        expect(attitude.value).toEqual([7, -5, 90]);
    });
});
