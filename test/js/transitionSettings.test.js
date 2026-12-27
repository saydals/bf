import { describe, expect, it } from "vitest";
import { sidebarItems } from "../../src/components/sidebar/sidebar_items.js";
import {
    TRANSITION_SETTINGS,
    TRANSITION_DEFAULTS,
    parseTransitionValue,
    parseTransitionParams,
    buildTransitionSetCommands,
    hasCliError,
} from "../../src/js/transitionSettings.js";

describe("transition settings (PG_VTOL_CONFIG CLI entries)", () => {
    it("matches the firmware setting names and ranges", () => {
        expect(TRANSITION_SETTINGS).toEqual([
            { key: "mc2fwDelay", name: "vtol_mc2fw_delay_ms", min: 0, max: 2000 },
            { key: "fw2mcDelay", name: "vtol_fw2mc_delay_ms", min: 0, max: 2000 },
            { key: "mc2fwTilt", name: "vtol_mc2fw_tilt_ms", min: 0, max: 3000 },
            { key: "fw2mcTilt", name: "vtol_fw2mc_tilt_ms", min: 0, max: 3000 },
            { key: "mc2fwMotorDelay", name: "vtol_mc2fw_motor_delay_ms", min: 0, max: 5000 },
        ]);
        expect(TRANSITION_DEFAULTS).toEqual({
            mc2fwDelay: 0,
            fw2mcDelay: 0,
            mc2fwTilt: 0,
            fw2mcTilt: 0,
            mc2fwMotorDelay: 0,
        });
    });

    it("parses values from `get` CLI replies", () => {
        expect(parseTransitionValue(["vtol_mc2fw_delay_ms = 250 0 2000"], "vtol_mc2fw_delay_ms")).toBe(250);
        expect(parseTransitionValue(["  vtol_fw2mc_tilt_ms = 3000 0 3000"], "vtol_fw2mc_tilt_ms")).toBe(3000);
        expect(parseTransitionValue(["vtol_mc2fw_delay_ms = 0 0 2000"], "vtol_mc2fw_delay_ms")).toBe(0);
        expect(parseTransitionValue(["vtol_mc2fw_motor_delay_ms = 1500 0 5000"], "vtol_mc2fw_motor_delay_ms")).toBe(
            1500,
        );
    });

    it("returns null for missing settings (unsupported firmware)", () => {
        expect(parseTransitionValue(["###ERROR : Invalid name"], "vtol_mc2fw_delay_ms")).toBeNull();
        expect(parseTransitionValue([], "vtol_mc2fw_delay_ms")).toBeNull();
        expect(parseTransitionValue(undefined, "vtol_mc2fw_delay_ms")).toBeNull();
        // A longer setting name must not match a shorter prefix query.
        expect(parseTransitionValue(["vtol_mc2fw_delay_ms = 5 0 2000"], "vtol_mc2fw_delay")).toBeNull();
    });

    it("parses all five params or none", () => {
        const replies = {
            vtol_mc2fw_delay_ms: ["vtol_mc2fw_delay_ms = 100 0 2000"],
            vtol_fw2mc_delay_ms: ["vtol_fw2mc_delay_ms = 200 0 2000"],
            vtol_mc2fw_tilt_ms: ["vtol_mc2fw_tilt_ms = 500 0 3000"],
            vtol_fw2mc_tilt_ms: ["vtol_fw2mc_tilt_ms = 0 0 3000"],
            vtol_mc2fw_motor_delay_ms: ["vtol_mc2fw_motor_delay_ms = 1500 0 5000"],
        };
        expect(parseTransitionParams(replies)).toEqual({
            mc2fwDelay: 100,
            fw2mcDelay: 200,
            mc2fwTilt: 500,
            fw2mcTilt: 0,
            mc2fwMotorDelay: 1500,
        });
        expect(parseTransitionParams({ ...replies, vtol_fw2mc_tilt_ms: ["###ERROR"] })).toBeNull();
    });

    it("builds CLI set commands in setting order", () => {
        expect(
            buildTransitionSetCommands({
                mc2fwDelay: 100,
                fw2mcDelay: 200,
                mc2fwTilt: 500,
                fw2mcTilt: 0,
                mc2fwMotorDelay: 1500,
            }),
        ).toEqual([
            "set vtol_mc2fw_delay_ms = 100",
            "set vtol_fw2mc_delay_ms = 200",
            "set vtol_mc2fw_tilt_ms = 500",
            "set vtol_fw2mc_tilt_ms = 0",
            "set vtol_mc2fw_motor_delay_ms = 1500",
        ]);
    });

    it("detects CLI error lines", () => {
        expect(hasCliError(["###ERROR : Invalid value"])).toBe(true);
        expect(hasCliError(["vtol_mc2fw_delay_ms = 1 0 2000"])).toBe(false);
        expect(hasCliError(undefined)).toBe(false);
    });

    it("places the Transition tab immediately below Rescue Tuning with a Lucide plane icon", () => {
        const keys = sidebarItems.map((item) => item.key);
        expect(keys.indexOf("transition_tuning")).toBe(keys.indexOf("rescue_tuning") + 1);
        expect(sidebarItems.find((item) => item.key === "transition_tuning")).toMatchObject({
            mode: "connected",
            i18n: "tabTransitionTuning",
            icon: "i-lucide-plane-takeoff",
        });
    });
});
