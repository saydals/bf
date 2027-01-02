import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import MSP from "@/js/msp";
import FC from "@/js/fc";
import MSPCodes from "@/js/msp/MSPCodes";
import { mspHelper } from "@/js/msp/MSPHelper";
import { useAdjustmentsSave } from "@/composables/adjustments/useAdjustmentsSave";
import { createPinia, setActivePinia } from "pinia";
import { reactive } from "vue";
import {
    AUTO_CHANNEL,
    centerScaleToMinMax,
    minMaxToCenterScale,
    snapToChannelStep,
    getAdjustmentMode,
    getFunctionValueBounds,
    calcAdjustmentPreview,
    useAdjustmentsData,
} from "@/composables/adjustments/useAdjustmentsData";
import { useAdjustmentsPolling } from "@/composables/adjustments/useAdjustmentsPolling";
import { useFlightControllerStore } from "@/stores/fc";

vi.mock("@/js/gui_log", () => ({ gui_log: vi.fn() }));

describe("adjustment MSP round trip", () => {
    beforeEach(() => {
        FC.resetState();
        setActivePinia(createPinia());
    });
    afterEach(() => vi.restoreAllMocks());

    it.each([
        ["1.46.0", "4.5.4", 10, 30],
        ["1.46.0", "4.5.4", 6, 30],
        ["1.50.0", "4.5.4", 10, 30],
        ["1.50.0", "4.5.4", 6, 30],
        ["1.48.0", "4.6.0", 10, 18],
    ])("API %s FC %s: %i-byte records, %i slots", async (apiVersion, flightControllerVersion, width, count) => {
        const store = useFlightControllerStore();
        Object.assign(store.config, { apiVersion, flightControllerVersion });
        const bytes = new Uint8Array(count * width);
        bytes.set([0, 3, 0, 48, 32, 3], width);
        bytes.set([0, 2, 0, 48, 31, 2], bytes.length - width);
        const rows = reactive([]);
        const t = (key) => key;
        const ui = useAdjustmentsData(rows, t);
        const saved = vi.fn();
        const { saveAdjustments } = useAdjustmentsSave(rows, saved, t);
        const send = vi.spyOn(MSP, "send_message").mockImplementation((code, data, sent, callback) => {
            if (code === MSPCodes.MSP_ADJUSTMENT_RANGES) {
                expect(data).toEqual(apiVersion === "1.46.0" ? [10] : false);
                const body =
                    bytes.length >= 255 ? [255, code, bytes.length & 255, bytes.length >> 8] : [bytes.length, code];
                body.push(...bytes);
                const frame = Uint8Array.of(
                    36,
                    77,
                    62,
                    ...body,
                    body.reduce((a, b) => a ^ b),
                );
                const decoder = { ...MSP, callbacks: [], listeners: [(msg) => mspHelper.process_data(msg)] };
                decoder.read(frame.slice(0, 64));
                decoder.read(frame.slice(64));
            } else if (code === MSPCodes.MSP_SET_ADJUSTMENT_RANGE) {
                expect(data).toHaveLength(width + 1);
                bytes.set(data.slice(1), data[0] * width);
            }
            callback({});
        });
        const reload = async () => {
            await ui.loadMSPData();
            ui.initializeAdjustments();
            expect(rows).toHaveLength(count);
            expect(rows.at(-1).uiMode).toBe("selection");
        };
        await reload();
        expect(ui.supportsAbsolute.value).toBe(width === 10);
        if (width === 10) {
            ui.onModeChange(rows[1], "absolute");
            rows[1].valueRangeArray = [112, 488];
            saveAdjustments();
            expect([...bytes.slice(16, 20)]).toEqual([44, 1, 188, 0]);
            await reload();
            expect(rows[1].uiMode).toBe("absolute");
            expect(rows[1].valueRangeArray).toEqual([112, 488]);
        }
        ui.onModeChange(rows[1], "step");
        saveAdjustments();
        await reload();
        expect(rows[1].uiMode).toBe("step");
        expect(saved).toHaveBeenCalledTimes(width === 10 ? 2 : 1);
        send.mockImplementationOnce((code, data, sent, callback) => callback({ unsupported: true }));
        saved.mockClear();
        saveAdjustments();
        expect(saved).not.toHaveBeenCalled();
    });
});

describe("useAdjustmentsData pure helpers", () => {
    it("converts center/scale to min/max and back", () => {
        expect(centerScaleToMinMax(50, 25)).toEqual({ min: 25, max: 75 });
        expect(centerScaleToMinMax(10, 30)).toEqual({ min: 0, max: 40 });
        expect(minMaxToCenterScale(25, 75)).toEqual({ center: 50, scale: 25 });
        expect(minMaxToCenterScale(0, 100)).toEqual({ center: 50, scale: 50 });
        // Ensures center stays >= 1 so Betaflight stays in absolute mode
        expect(minMaxToCenterScale(0, 0)).toEqual({ center: 1, scale: 0 });
    });

    it("snaps channel values to 25us steps within 900..2100", () => {
        expect(snapToChannelStep(1510)).toBe(1500);
        expect(snapToChannelStep(1515)).toBe(1525);
        expect(snapToChannelStep(800)).toBe(900);
        expect(snapToChannelStep(2500)).toBe(2100);
    });

    it("identifies adjustment modes correctly", () => {
        expect(getAdjustmentMode(12, 0)).toBe("selection");
        expect(getAdjustmentMode(12, 100)).toBe("selection");
        expect(getAdjustmentMode(6, 50)).toBe("absolute");
        expect(getAdjustmentMode(6, 0)).toBe("step");
        // Wire 3 (Level Roll Trim) and 32 (Level Pitch Trim) support both step and absolute
        expect(getAdjustmentMode(3, 0)).toBe("step");
        expect(getAdjustmentMode(3, 300)).toBe("absolute");
        expect(getAdjustmentMode(32, 0)).toBe("step");
        expect(getAdjustmentMode(32, 300)).toBe("absolute");
    });

    it("expands value bounds when existing max exceeds function default", () => {
        expect(getFunctionValueBounds(2, 50)).toEqual({ min: 0, max: 100 });
        expect(getFunctionValueBounds(2, 300)).toEqual({ min: 0, max: 300 });
        expect(getFunctionValueBounds(6, 100)).toEqual({ min: 0, max: 250 });
        expect(getFunctionValueBounds(3, 0)).toEqual({ min: 0, max: 600 });
        expect(getFunctionValueBounds(32, 0)).toEqual({ min: 0, max: 600 });
    });

    it("calculates live preview values for absolute, step, and selection modes", () => {
        const absAdj = {
            enabled: true,
            mode: "absolute",
            adjustmentFunction: 6,
            range: { start: 1300, end: 1700 },
            adjustmentCenter: 50,
            adjustmentScale: 25,
        };
        expect(calcAdjustmentPreview(absAdj, 1100, 1500)).toEqual({ active: false, value: null, label: "-" });
        expect(calcAdjustmentPreview(absAdj, 1500, 1000)).toEqual({ active: true, value: 25, label: "25" });
        expect(calcAdjustmentPreview(absAdj, 1500, 1500)).toEqual({ active: true, value: 50, label: "50" });
        expect(calcAdjustmentPreview(absAdj, 1500, 2000)).toEqual({ active: true, value: 75, label: "75" });

        // Level trim knob mapping: 1000..1500..2000 -> -30.0°..0.0°..+30.0°
        const levelPitchKnob = {
            enabled: true,
            mode: "absolute",
            adjustmentFunction: 32,
            range: { start: 900, end: 2100 },
            adjustmentCenter: 300,
            adjustmentScale: 300,
        };
        expect(calcAdjustmentPreview(levelPitchKnob, 1500, 1000)).toEqual({ active: true, value: 0, label: "-30.0°" });
        expect(calcAdjustmentPreview(levelPitchKnob, 1500, 1500)).toEqual({ active: true, value: 300, label: "0.0°" });
        expect(calcAdjustmentPreview(levelPitchKnob, 1500, 2000)).toEqual({
            active: true,
            value: 600,
            label: "+30.0°",
        });

        const stepAdj = {
            enabled: true,
            mode: "step",
            range: { start: 1300, end: 1700 },
            adjustmentCenter: 0,
            adjustmentScale: 0,
        };
        expect(calcAdjustmentPreview(stepAdj, 1500, 1100)).toEqual({ active: true, value: null, label: "−" });
        expect(calcAdjustmentPreview(stepAdj, 1500, 1500)).toEqual({ active: true, value: null, label: "0" });
        expect(calcAdjustmentPreview(stepAdj, 1500, 1900)).toEqual({ active: true, value: null, label: "+" });

        const selAdj = {
            enabled: true,
            mode: "selection",
            range: { start: 1300, end: 1700 },
            adjustmentCenter: 0,
            adjustmentScale: 0,
        };
        expect(calcAdjustmentPreview(selAdj, 1500, 1800)).toEqual({ active: true, value: null, label: "1800µs" });
    });
});

describe("useAdjustmentsData & useAdjustmentsPolling integration", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
    });

    it("auto-sets range around current RC channel position on double-click", () => {
        const adjustments = reactive([]);
        const { autoSetRangeAroundChannel } = useAdjustmentsData(adjustments, (k) => k);

        const adj = reactive({ enabled: true, range: { start: 900, end: 900 } });
        autoSetRangeAroundChannel(adj, 1500);
        expect(adj.range).toEqual({ start: 1450, end: 1550 });

        autoSetRangeAroundChannel(adj, 900);
        expect(adj.range).toEqual({ start: 900, end: 950 });

        autoSetRangeAroundChannel(adj, 2100);
        expect(adj.range).toEqual({ start: 2050, end: 2100 });
    });

    it("detects moved AUX channel when set to AUTO", () => {
        const fcStore = useFlightControllerStore();
        fcStore.rc = {
            active_channels: 8,
            channels: [1500, 1500, 1500, 1500, 1000, 1500, 1500, 1500],
        };

        const adjustments = reactive([
            {
                enabled: true,
                auxChannelIndex: AUTO_CHANNEL,
                auxSwitchChannelIndex: 0,
            },
        ]);

        const { detectAutoChannels } = useAdjustmentsPolling(adjustments);

        // First call records baseline
        detectAutoChannels();
        expect(adjustments[0].auxChannelIndex).toBe(AUTO_CHANNEL);

        // Move AUX 3 (channels[6]) by > 100us
        fcStore.rc.channels = [1500, 1500, 1500, 1500, 1000, 1500, 1900, 1500];
        detectAutoChannels();
        expect(adjustments[0].auxChannelIndex).toBe(2);
    });
});
