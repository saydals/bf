import { computed, onUnmounted, ref, type Ref } from "vue";
import FC from "@/js/fc";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import { isConnectionClosedError, isMspCliSupported, scheduleReconnect, send } from "../useMspCliSession";

export function useY3Defaults(testing: Ref<boolean>, saving: Ref<boolean>) {
    const isY3 = computed(
        () => FC.CONFIG.apiVersion === "1.46.0" && FC.CONFIG.numProfiles === 6 && isMspCliSupported(),
    );
    const confirmReset = ref(false);
    const resetting = ref(false);
    const resetFailed = ref(false);
    let disposed = false;
    onUnmounted(() => (disposed = true));

    const blocked = () => disposed || !isY3.value || testing.value || saving.value || (FC.CONFIG.mode & 1) !== 0;

    async function resetY3() {
        if (!confirmReset.value || resetting.value || blocked()) return;
        confirmReset.value = false;
        resetting.value = true;
        resetFailed.value = false;
        try {
            // Recheck ARM and the profile count immediately before the destructive CLI command.
            const status = await MSP.promise(MSPCodes.MSP_STATUS_EX);
            if (!status || status.unsupported || status.crcError || status.length < 15 || blocked()) {
                resetFailed.value = true;
                return;
            }
            // `defaults` saves and reboots by itself, often closing the link before the CLI terminator.
            const result = send("defaults", { timeoutMs: 5000 });
            scheduleReconnect();
            const lines = await result;
            resetFailed.value = lines.some((line: string) => line.includes("###ERROR"));
        } catch (error) {
            if (!isConnectionClosedError(error)) {
                resetFailed.value = true;
                console.error("[Motors] Y3 defaults failed", error);
            }
        } finally {
            resetting.value = false;
        }
    }
    return { isY3, confirmReset, resetting, resetFailed, resetY3 };
}
