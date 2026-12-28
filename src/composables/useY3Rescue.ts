import { computed, onMounted, onUnmounted, ref } from "vue";
import FC from "@/js/fc";
import GUI from "@/js/gui";
import CONFIGURATOR from "@/js/data_storage";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import { mspHelper } from "@/js/msp/MSPHelper";
import { validRescue, type RescueSettings } from "@/js/y3Rescue";

async function request(code: number, bytes?: number[]) {
    const response = await MSP.promise(code, bytes);
    if (!response || response.crcError || response.unsupported) {
        throw new Error(`MSP request failed: ${code}`);
    }
    return response;
}

async function readSettings(): Promise<RescueSettings> {
    const response = await request(MSPCodes.MSP2_Y3_RESCUE);
    if (!response.rescue) {
        throw new Error("Missing or incompatible Y3 rescue data");
    }
    return response.rescue;
}

export function useY3Rescue() {
    const autopilot = ref(false);
    const settings = ref<RescueSettings>();
    const baseline = ref("");
    const busy = ref(false);
    const message = ref("");
    const online = computed(() => CONFIGURATOR.connectionValid && !CONFIGURATOR.virtualMode);
    const readable = ref(false);
    const dirty = computed(() => !!settings.value && JSON.stringify(settings.value) !== baseline.value);
    const valid = computed(() => online.value && readable.value && !!settings.value && validRescue(settings.value));
    let disposed = false;
    onUnmounted(() => (disposed = true));

    async function refresh() {
        if (busy.value || !online.value) return;
        busy.value = true;
        message.value = "";
        try {
            // Only the four-profile autopilot fork requires a live Profile 3 switch.
            await request(MSPCodes.MSP_STATUS_EX);
            if (disposed || !online.value) return;
            if (FC.CONFIG.apiVersion === "1.50.0" && FC.CONFIG.numProfiles === 4) {
                autopilot.value = true;
                return;
            }
            settings.value = await readSettings();
            baseline.value = JSON.stringify(settings.value);
            readable.value = true;
        } catch (error) {
            readable.value = false;
            console.error("[Y3 Rescue] Read failed", error);
            message.value = "y3LoadError";
        } finally {
            busy.value = false;
            if (!disposed && !autopilot.value) GUI.content_ready();
        }
    }

    async function save() {
        if (busy.value || !dirty.value || !valid.value) return;
        busy.value = true;
        message.value = "";
        try {
            const expected = JSON.stringify(settings.value);
            const payload = mspHelper.crunch(MSPCodes.MSP2_SET_Y3_RESCUE, settings.value);
            await request(MSPCodes.MSP2_SET_Y3_RESCUE, payload);
            await request(MSPCodes.MSP_EEPROM_WRITE);
            if (JSON.stringify(await readSettings()) !== expected) {
                throw new Error("Rescue readback differs from submitted values");
            }
            baseline.value = expected;
            message.value = "y3Saved";
        } catch (error) {
            console.error("[Y3 Rescue] Save failed", error);
            message.value = "y3SaveError";
        } finally {
            busy.value = false;
        }
    }

    onMounted(refresh);
    return { autopilot, settings, online, readable, busy, dirty, valid, message, refresh, save };
}
