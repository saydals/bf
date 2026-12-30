import { computed, ref, watch } from "vue";
import { useConnectionStore } from "@/stores/connection";
import { useFlightControllerStore } from "@/stores/fc";

export function useSetupAttitude() {
    const connection = useConnectionStore();
    const fc = useFlightControllerStore();
    const isVirtual = computed(() => connection.connectionValid && connection.virtualMode);
    const preview = ref([0, 0, 0]); // Roll, pitch, yaw in MSP attitude order, never written to the FC.
    const attitude = computed(() => (isVirtual.value ? preview.value : fc.sensorData.kinematics));

    watch(isVirtual, () => {
        preview.value.fill(0);
    });

    return { isVirtual, preview, attitude };
}
