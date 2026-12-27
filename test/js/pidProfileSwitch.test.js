import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import { routeLocationKey } from "vue-router";
import { createPinia } from "pinia";
import FC from "@/js/fc";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import PidTuningTab from "@/components/tabs/PidTuningTab.vue";
import { usePidTuningStore } from "@/stores/pidTuning";

vi.mock("@/js/msp", () => ({ default: { promise: vi.fn() } }));
vi.mock("@/js/msp/MSPHelper", () => ({ mspHelper: { crunch: vi.fn() } }));
vi.mock("@/js/gui", () => ({ default: { content_ready: vi.fn() } }));
vi.mock("@/js/gui_log", () => ({ gui_log: vi.fn() }));
vi.mock("@/js/localization", () => ({ i18n: { getMessage: (key, args) => `${key} ${args}` } }));
vi.mock("@/js/utils/isExpertModeEnabled", () => ({ isExpertModeEnabled: () => false }));
vi.mock("@/composables/useTuningSliders", () => ({ validateTuningSliders: vi.fn() }));
vi.mock("@/composables/useDialog", () => ({ useDialog: () => ({}) }));
vi.mock("i18next-vue", () => ({ useTranslation: () => ({ t: (key) => key }) }));
vi.mock("@/components/tabs/BaseTab.vue", () => ({ default: { template: "<div><slot /></div>" } }));
vi.mock("@/components/elements/SettingRow.vue", () => ({ default: { template: "<div><slot /></div>" } }));
vi.mock("@/components/elements/WikiButton.vue", () => ({ default: () => null }));
vi.mock("@/components/tabs/pid-tuning/PidSubTab.vue", () => ({ default: () => null }));
vi.mock("@/components/tabs/pid-tuning/RatesSubTab.vue", () => ({ default: () => null }));
vi.mock("@/components/tabs/pid-tuning/FilterSubTab.vue", () => ({ default: () => null }));

describe("PID tuning switch changes", () => {
    let app, root;
    const ready = () =>
        vi.waitFor(() => expect(root.querySelector("form").parentElement.hasAttribute("inert")).toBe(false));

    beforeEach(async () => {
        FC.resetState();
        Object.assign(FC.CONFIG, { apiVersion: "1.47.0", profile: 0, rateProfile: 0, numProfiles: 6 });
        MSP.promise.mockReset().mockResolvedValue({});
        root = document.createElement("div");
        app = createApp(PidTuningTab);
        app.use(createPinia());
        app.config.globalProperties.$t = (key) => key;
        app.provide(routeLocationKey, { path: "/" });
        app.mount(root);
        await nextTick();
        await ready();
        MSP.promise.mockClear();
    });

    afterEach(() => app.unmount());

    it("tracks same-aircraft PID switches and independent rate switches without selecting or saving", async () => {
        FC.CONFIG.profile = 1;
        await nextTick();
        expect(root.querySelector("[role=combobox]").textContent).toContain("pidTuningProfileOption 2");
        await ready();
        root.querySelectorAll("[role=tab]")[1].dispatchEvent(new MouseEvent("mousedown", { button: 0 }));
        FC.CONFIG.rateProfile = 2;
        await nextTick();
        expect(root.querySelector("[role=combobox]").textContent).toContain("pidTuningRateProfileOption 3");
        await ready();
        const codes = MSP.promise.mock.calls.map(([code]) => code);
        expect(codes.filter((code) => code === MSPCodes.MSP_PID)).toHaveLength(2);
        expect(codes).not.toContain(MSPCodes.MSP_SELECT_SETTING);
        expect(codes).not.toContain(MSPCodes.MSP_EEPROM_WRITE);
    });

    it("reads the final profile again when the switch moves during a reload", async () => {
        MSP.promise.mockImplementationOnce(async () => {
            FC.CONFIG.profile = 2;
            return {};
        });
        FC.CONFIG.profile = 1;
        await nextTick();
        await ready();
        expect(root.querySelector("[role=combobox]").textContent).toContain("pidTuningProfileOption 3");
        expect(MSP.promise.mock.calls.filter(([code]) => code === MSPCodes.MSP_PID)).toHaveLength(2);
    });

    it("keeps unsaved settings locked until the original profile returns", async () => {
        usePidTuningStore().hasChanges = true;
        FC.CONFIG.profile = 3;
        await nextTick();
        expect(root.querySelector("[role=combobox]").textContent).toContain("pidTuningProfileOption 4");
        expect(root.querySelector("[role=alert]")).toBeTruthy();
        expect(root.querySelectorAll(".content_toolbar button")[1].disabled).toBe(true);
        FC.CONFIG.profile = 0;
        await nextTick();
        expect(root.querySelector("[role=alert]")).toBeNull();
        expect(root.querySelectorAll(".content_toolbar button")[1].disabled).toBe(false);
        expect(MSP.promise).not.toHaveBeenCalled();
    });
});
