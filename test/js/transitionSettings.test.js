import { describe, expect, it } from "vitest";
import enMessages from "../../locales/en/messages.json";
import koMessages from "../../locales/ko/messages.json";
import { sidebarItems } from "../../src/components/sidebar/sidebar_items.js";
import {
    TRANSITION_SETTINGS,
    TRANSITION_DEFAULTS,
    parseTransitionValue,
    parseTransitionParams,
    buildTransitionSetCommands,
    hasCliError,
} from "../../src/js/transitionSettings.js";

describe("transition settings (PG_VTOL_CONFIG / PG_VTOL_TAIL_CONFIG / PG_SERVO_CONFIG CLI entries)", () => {
    const required = [
        "vtol_mc2fw_delay_ms",
        "vtol_fw2mc_delay_ms",
        "vtol_mc2fw_tilt_ms",
        "vtol_fw2mc_tilt_ms",
        "vtol_mc2fw_motor_delay_ms",
    ];
    const reply = (name, value) => [`${name} = ${value} 0 9999`];
    const requiredReplies = () => Object.fromEntries(required.map((name, i) => [name, reply(name, i * 100)]));

    it("matches the firmware setting names, ranges and defaults", () => {
        expect(
            TRANSITION_SETTINGS.map(({ key, name, min, max, group, optional, defaultValue }) => [
                key,
                name,
                min,
                max,
                group,
                optional,
                defaultValue,
            ]),
        ).toEqual([
            ["mc2fwDelay", "vtol_mc2fw_delay_ms", 0, 2000, "transition", false, 0],
            ["fw2mcDelay", "vtol_fw2mc_delay_ms", 0, 2000, "transition", false, 0],
            ["mc2fwTilt", "vtol_mc2fw_tilt_ms", 0, 3000, "transition", false, 0],
            ["fw2mcTilt", "vtol_fw2mc_tilt_ms", 0, 3000, "transition", false, 0],
            ["mc2fwMotorDelay", "vtol_mc2fw_motor_delay_ms", 0, 5000, "transition", false, 0],
            ["mc2fwMotorFade", "vtol_mc2fw_motor_fade_ms", 0, 3000, "transition", true, 0],
            ["tailFf", "vtol_tail_ff", 0, 100, "tail", true, 20],
            ["tailIdle", "vtol_tail_idle", 0, 100, "tail", true, 6],
            ["tailMax", "vtol_tail_max", 0, 100, "tail", true, 100],
            ["levelPitch", "vtol_level_pitch", -200, 200, "tail", true, 0],
            ["servoPwmRate", "servo_pwm_rate", 50, 498, "servo", true, 50],
            ["servoLowpassHz", "servo_lowpass_hz", 0, 400, "servo", true, 0],
        ]);
        expect(TRANSITION_DEFAULTS).toMatchObject({
            mc2fwDelay: 0,
            mc2fwMotorFade: 0,
            tailFf: 20,
            tailIdle: 6,
            tailMax: 100,
            levelPitch: 0,
            servoPwmRate: 50,
            servoLowpassHz: 0,
        });
    });

    it("keeps every default inside min..max", () => {
        for (const { min, max, defaultValue } of TRANSITION_SETTINGS) {
            expect(defaultValue).toBeGreaterThanOrEqual(min);
            expect(defaultValue).toBeLessThanOrEqual(max);
        }
    });

    it("parses values from `get` CLI replies", () => {
        expect(parseTransitionValue(["vtol_mc2fw_delay_ms = 250 0 2000"], "vtol_mc2fw_delay_ms")).toBe(250);
        expect(parseTransitionValue(["  vtol_fw2mc_tilt_ms = 3000 0 3000"], "vtol_fw2mc_tilt_ms")).toBe(3000);
        expect(parseTransitionValue(["vtol_level_pitch = -35 -200 200"], "vtol_level_pitch")).toBe(-35);
    });

    it("returns null for missing settings (unsupported firmware)", () => {
        expect(parseTransitionValue(["###ERROR : Invalid name"], "vtol_mc2fw_delay_ms")).toBeNull();
        expect(parseTransitionValue([], "vtol_mc2fw_delay_ms")).toBeNull();
        expect(parseTransitionValue(undefined, "vtol_mc2fw_delay_ms")).toBeNull();
        // A longer setting name must not match a shorter prefix query.
        expect(parseTransitionValue(["vtol_mc2fw_delay_ms = 5 0 2000"], "vtol_mc2fw_delay")).toBeNull();
    });

    it("parses all settings when the firmware exposes them", () => {
        const replies = {
            ...requiredReplies(),
            vtol_mc2fw_motor_fade_ms: reply("vtol_mc2fw_motor_fade_ms", 800),
            vtol_tail_ff: reply("vtol_tail_ff", 25),
            vtol_tail_idle: reply("vtol_tail_idle", 5),
            vtol_tail_max: reply("vtol_tail_max", 90),
            vtol_level_pitch: reply("vtol_level_pitch", -10),
            servo_pwm_rate: reply("servo_pwm_rate", 160),
            servo_lowpass_hz: reply("servo_lowpass_hz", 20),
        };
        const parsed = parseTransitionParams(replies);
        expect(parsed.params).toMatchObject({
            mc2fwMotorFade: 800,
            tailFf: 25,
            tailIdle: 5,
            tailMax: 90,
            levelPitch: -10,
            servoPwmRate: 160,
            servoLowpassHz: 20,
        });
        expect(parsed.supported.size).toBe(TRANSITION_SETTINGS.length);
    });

    it("parses with only the required settings when optional ones are missing", () => {
        const parsed = parseTransitionParams({ ...requiredReplies(), vtol_tail_ff: ["###ERROR IN get: INVALID NAME"] });
        expect([...parsed.supported].sort()).toEqual([
            "fw2mcDelay",
            "fw2mcTilt",
            "mc2fwDelay",
            "mc2fwMotorDelay",
            "mc2fwTilt",
        ]);
        expect(parsed.params).toEqual({
            mc2fwDelay: 0,
            fw2mcDelay: 100,
            mc2fwTilt: 200,
            fw2mcTilt: 300,
            mc2fwMotorDelay: 400,
        });
    });

    it("returns null when a required setting is missing", () => {
        expect(parseTransitionParams({ ...requiredReplies(), vtol_fw2mc_tilt_ms: ["###ERROR"] })).toBeNull();
    });

    it("builds CLI set commands in setting order, skipping unsupported keys", () => {
        const params = {
            mc2fwDelay: 100,
            fw2mcDelay: 200,
            mc2fwTilt: 500,
            fw2mcTilt: 0,
            mc2fwMotorDelay: 1500,
            mc2fwMotorFade: 800,
            tailFf: 20,
        };
        expect(
            buildTransitionSetCommands(
                params,
                new Set(["mc2fwDelay", "fw2mcDelay", "mc2fwTilt", "fw2mcTilt", "mc2fwMotorDelay"]),
            ),
        ).toEqual([
            "set vtol_mc2fw_delay_ms = 100",
            "set vtol_fw2mc_delay_ms = 200",
            "set vtol_mc2fw_tilt_ms = 500",
            "set vtol_fw2mc_tilt_ms = 0",
            "set vtol_mc2fw_motor_delay_ms = 1500",
        ]);
        const all = buildTransitionSetCommands(params, new Set(["mc2fwMotorFade", "tailFf"]));
        expect(all).toEqual(["set vtol_mc2fw_motor_fade_ms = 800", "set vtol_tail_ff = 20"]);
    });

    it("detects CLI error lines", () => {
        expect(hasCliError(["###ERROR : Invalid value"])).toBe(true);
        expect(hasCliError(["vtol_mc2fw_delay_ms = 1 0 2000"])).toBe(false);
        expect(hasCliError(undefined)).toBe(false);
    });

    it("places the Y3VTOL tab immediately below Rescue Tuning with a Lucide plane icon", () => {
        const keys = sidebarItems.map((item) => item.key);
        expect(keys.indexOf("transition_tuning")).toBe(keys.indexOf("rescue_tuning") + 1);
        expect(sidebarItems.find((item) => item.key === "transition_tuning")).toMatchObject({
            mode: "connected",
            i18n: "tabTransitionTuning",
            icon: "i-lucide-plane-takeoff",
        });
    });

    it("labels the tab Y3VTOL in English and Korean, with every page string translated to Korean", () => {
        // Tab name is a proper name: identical in both locales.
        expect(enMessages.tabTransitionTuning.message).toBe("Y3VTOL");
        expect(koMessages.tabTransitionTuning.message).toBe("Y3VTOL");
        // Korean system locale must not fall back to English for any page string.
        const pageKeys = Object.keys(enMessages).filter(
            (key) => key === "tabTransitionTuning" || key.startsWith("transitionTuning"),
        );
        expect(pageKeys.length).toBeGreaterThan(0);
        for (const key of pageKeys) {
            expect(koMessages[key]?.message, key).toBeTruthy();
        }
    });
});
