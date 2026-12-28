import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, type App } from "vue";
import { decodeRescue, encodeRescue, rescueSections, validRescue } from "../../src/js/y3Rescue";
import { useY3Rescue } from "../../src/composables/useY3Rescue";
import MSPCodes from "../../src/js/msp/MSPCodes";
import CONFIGURATOR from "../../src/js/data_storage";
import messages from "../../locales/en/messages.json";

const { send, config } = vi.hoisted(() => ({
    send: vi.fn(),
    config: { apiVersion: "1.46.0", numProfiles: 6 },
}));
vi.mock("@/js/msp", () => ({ default: { promise: send } }));
vi.mock("@/js/fc", () => ({ default: { CONFIG: config } }));
vi.mock("@/js/gui", () => ({ default: { content_ready: vi.fn() } }));
vi.mock("@/js/msp/MSPHelper", () => ({
    mspHelper: { crunch: (_code: number, settings: Parameters<typeof encodeRescue>[0]) => encodeRescue(settings) },
}));

// Firmware order, with distinct values for shared fields and each PID slot.
function packet() {
    const view = new DataView(new ArrayBuffer(122));
    view.setUint8(0, 1);
    view.setUint8(1, 1);
    const words = [
        8, 0, 1, 0, 10, 50, 1500, 45, 100, 1100, 1350, 1700, 20, 75, 20, 9, 1, 0, 1, 11, 30, 750, 40, 20, 1150, 1275,
        1800, 21, 80, 19, 75, 15, 16, 2, 751, 150, 4, 155, 10, 15, 16, 20, 8, 40, 12, 30, 31, 32, 500, 1, 101, 102, 103,
        25, 4, 15, 16, 35, 33, 2,
    ];
    words.forEach((word, i) => view.setUint16(2 + i * 2, word, true));
    return view;
}

describe("Y3 Rescue wire format", () => {
    it("preserves both modes and PID 3 when changing one shared value", () => {
        const view = packet();
        const settings = decodeRescue(view)!;
        expect(settings.fw.gps_rescue_ground_speed).toBe(1500);
        expect(settings.mc.gps_rescue_ground_speed).toBe(750);
        expect(settings.mc.gps_rescue_ascend_rate).toBe(751);
        expect(settings.fw.f_roll).toBe(500);
        expect(settings.fw.d_min_pitch).toBe(4);
        expect(settings.fw.f_yaw).toBe(33);
        settings.mc.gps_rescue_min_sats = 12;
        view.setUint16(32, 12, true);
        expect(encodeRescue(settings)).toEqual(Array.from(new Uint8Array(view.buffer)));
    });

    it("rejects incompatible replies, invalid values and inverted throttle limits", () => {
        const view = packet();
        const settings = decodeRescue(view)!;
        expect(decodeRescue(new DataView(view.buffer, 0, 120))).toBeUndefined();
        view.setUint8(0, 2);
        expect(decodeRescue(view)).toBeUndefined();
        settings.mc.gps_rescue_min_sats = 4;
        expect(() => encodeRescue(settings)).toThrow();
        settings.mc.gps_rescue_min_sats = 10;
        settings.fw.gps_rescue_throttle_hover = 1800;
        expect(validRescue(settings)).toBe(false);
    });

    it("labels every control, separates mode-specific meanings and hides unsupported MAG", () => {
        const sections = rescueSections(true);
        const fields = sections.flatMap((s) => s.groups.flatMap((g) => g.fields));
        expect(new Set(fields.map((f) => f.cli)).size).toBe(45);
        expect(rescueSections(false)[0].groups[0].fields).toHaveLength(2);
        for (const field of fields) {
            expect(messages).toHaveProperty(field.label);
            if (field.split) {
                expect(messages).toHaveProperty(`${field.label}_fw`);
                expect(messages).toHaveProperty(`${field.label}_mc`);
            } else {
                expect(messages).toHaveProperty(field.help || `${field.label}Help`);
            }
        }
    });
});

describe("Rescue firmware selection and persistence", () => {
    let app: App;
    async function mount(connected = true) {
        CONFIGURATOR.connectionValid = connected;
        let state: ReturnType<typeof useY3Rescue>;
        app = createApp({
            setup() {
                state = useY3Rescue();
                return () => null;
            },
        });
        app.mount(document.createElement("div"));
        await vi.waitFor(() => expect(state.busy.value).toBe(false));
        return state!;
    }
    afterEach(() => {
        app.unmount();
        CONFIGURATOR.connectionValid = false;
        send.mockReset();
        Object.assign(config, { apiVersion: "1.46.0", numProfiles: 6 });
        vi.restoreAllMocks();
    });

    it("does not send any commands when previewing without an FC", async () => {
        const state = await mount(false);
        await state.refresh();
        await state.save();
        expect(state.readable.value).toBe(false);
        expect(state.valid.value).toBe(false);
        expect(send).not.toHaveBeenCalled();
    });

    it("keeps the preview read-only after an error and allows retrying", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        send.mockResolvedValueOnce({}).mockResolvedValueOnce({ rescue: decodeRescue(packet()) });
        const state = await mount();
        state.settings.value!.mc.gps_rescue_min_sats = 14;
        send.mockResolvedValueOnce({ crcError: true });
        await state.refresh();
        expect(state.readable.value).toBe(false);
        expect(state.valid.value).toBe(false);
        await state.save();
        expect(send).toHaveBeenCalledTimes(3);
        send.mockResolvedValueOnce({}).mockResolvedValueOnce({ rescue: decodeRescue(packet()) });
        await state.refresh();
        expect(state.readable.value).toBe(true);
        expect(state.message.value).toBe("");
        expect(state.valid.value).toBe(true);
        expect(state.dirty.value).toBe(false);
    });

    it("keeps the autopilot tab for the four-profile firmware", async () => {
        Object.assign(config, { apiVersion: "1.50.0", numProfiles: 4 });
        send.mockResolvedValue({});
        expect((await mount()).autopilot.value).toBe(true);
        expect(send).toHaveBeenCalledTimes(1);
    });

    it("never switches profiles on unsupported Y3 firmware", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        send.mockResolvedValueOnce({}).mockResolvedValueOnce({ unsupported: true });
        const state = await mount();
        expect(state.autopilot.value).toBe(false);
        expect(state.message.value).toBe("y3LoadError");
        expect(send.mock.calls.map(([code]) => code)).toEqual([MSPCodes.MSP_STATUS_EX, MSPCodes.MSP2_Y3_RESCUE]);
    });

    it("requires successful write, EEPROM and matching readback before clearing edits", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        send.mockResolvedValueOnce({}).mockResolvedValueOnce({ rescue: decodeRescue(packet()) });
        const state = await mount();
        state.settings.value!.fw.gps_rescue_min_sats = 13;
        send.mockResolvedValueOnce({ unsupported: true });
        await state.save();
        expect(send).toHaveBeenCalledTimes(3);
        expect(state.message.value).toBe("y3SaveError");
        send.mockResolvedValueOnce({})
            .mockResolvedValueOnce({})
            .mockResolvedValueOnce({ rescue: decodeRescue(packet()) });
        await state.save();
        expect(state.dirty.value).toBe(true);
        send.mockResolvedValueOnce({})
            .mockResolvedValueOnce({})
            .mockResolvedValueOnce({ rescue: state.settings.value });
        await state.save();
        expect(state.dirty.value).toBe(false);
        expect(send.mock.calls.slice(-3).map(([code]) => code)).toEqual([
            MSPCodes.MSP2_SET_Y3_RESCUE,
            MSPCodes.MSP_EEPROM_WRITE,
            MSPCodes.MSP2_Y3_RESCUE,
        ]);
    });
});
