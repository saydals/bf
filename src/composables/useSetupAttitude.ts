import { computed, ref, watch } from "vue";
import { useConnectionStore } from "@/stores/connection";
import { useFlightControllerStore } from "@/stores/fc";

export function useSetupAttitude() {
    const connection = useConnectionStore();
    const fc = useFlightControllerStore();
    const isVirtual = computed(() => connection.connectionValid && connection.virtualMode);
    const preview = ref([0, 0, 0]); // Roll, pitch, yaw in MSP attitude order, never written to the FC.
    const attitude = computed(() => {
        if (isVirtual.value) {
            return preview.value;
        }
        const kinematics = fc.sensorData.kinematics;
        // accelerometerTrims = [pitch (0.1deg), roll (0.1deg)]; matches firmware pid.c (attitude - angleTrim) / 10
        const trimPitch = Number(fc.config.accelerometerTrims?.[0] ?? 0);
        const trimRoll = Number(fc.config.accelerometerTrims?.[1] ?? 0);
        if (trimPitch === 0 && trimRoll === 0) {
            return kinematics;
        }
        return [kinematics[0] - trimRoll / 10, kinematics[1] - trimPitch / 10, kinematics[2]];
    });

    watch(isVirtual, () => {
        preview.value.fill(0);
    });

    return { isVirtual, preview, attitude };
}
