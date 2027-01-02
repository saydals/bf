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

describe("transition settings (PG_VTOL_CONFIG / PG_VTOL_TAIL_CONFIG / PG_VTOL_TRANS_CONFIG / misc CLI entries)", () => {
    const required = [
        "vtol_mc2fw_delay_ms",
        "vtol_fw2mc_delay_ms",
        "vtol_mc2fw_tilt_ms",
        "vtol_fw2mc_tilt_ms",
        "vtol_mc2fw_motor_delay_ms",
    ];
    const reply = (name, value) => [`${name} = ${value} 0 9999`];
    const lookupReply = (name, value) => [`${name} = ${value}`, "Allowed values: OFF, ON"];
    const requiredReplies = () => Object.fromEntries(required.map((name, i) => [name, reply(name, i * 100)]));

    it("matches the firmware setting names, ranges, groups and defaults", () => {
        expect(
            TRANSITION_SETTINGS.map(({ key, name, min, max, group, optional, defaultValue, format }) => [
                key,
                name,
                min,
                max,
                group,
                optional,
                defaultValue,
                format ?? "int",
            ]),
        ).toEqual([
            ["mc2fwDelay", "vtol_mc2fw_delay_ms", 0, 2000, "transition", false, 0, "int"],
            ["fw2mcDelay", "vtol_fw2mc_delay_ms", 0, 2000, "transition", false, 0, "int"],
            ["mc2fwTilt", "vtol_mc2fw_tilt_ms", 0, 3000, "transition", false, 0, "int"],
            ["fw2mcTilt", "vtol_fw2mc_tilt_ms", 0, 3000, "transition", false, 0, "int"],
            ["mc2fwMotorDelay", "vtol_mc2fw_motor_delay_ms", 0, 5000, "transition", false, 0, "int"],
            ["mc2fwMotorFade", "vtol_mc2fw_motor_fade_ms", 0, 3000, "transition", true, 0, "int"],
            ["mc2fwRollGain", "vtol_mc2fw_roll_gain", 0, 200, "transition", true, 100, "int"],
            ["mc2fwYawMotorGain", "vtol_mc2fw_yaw_motor_gain", 0, 200, "transition", true, 100, "int"],
            ["mc2fwYawServoGain", "vtol_mc2fw_yaw_servo_gain", 0, 200, "transition", true, 100, "int"],
            ["mc2fwPitchGain", "vtol_mc2fw_pitch_gain", 0, 200, "transition", true, 100, "int"],
            ["mc2fwLiftComp", "vtol_mc2fw_lift_comp", 0, 100, "transition", true, 0, "int"],
            ["fw2mcRollGain", "vtol_fw2mc_roll_gain", 0, 200, "transition", true, 100, "int"],
            ["fw2mcYawMotorGain", "vtol_fw2mc_yaw_motor_gain", 0, 200, "transition", true, 100, "int"],
            ["fw2mcYawServoGain", "vtol_fw2mc_yaw_servo_gain", 0, 200, "transition", true, 100, "int"],
            ["fw2mcMinThrottle", "vtol_fw2mc_min_throttle", 1000, 2000, "transition", true, 1000, "int"],
            ["transItermCarry", "vtol_trans_iterm_carry", 0, 100, "transition", true, 100, "int"],
            ["transForceAngle", "vtol_trans_force_angle", 0, 1, "transition", true, 1, "off_on"],
            ["tailFf", "vtol_tail_ff", 0, 100, "tail", true, 20, "int"],
            ["tailIdle", "vtol_tail_idle", 0, 100, "tail", true, 6, "int"],
            ["tailMax", "vtol_tail_max", 0, 100, "tail", true, 100, "int"],
            ["servoPwmRate", "servo_pwm_rate", 50, 498, "misc", true, 50, "int"],
            ["flyawayDisarm", "runaway_takeoff_prevention", 0, 1, "misc", true, 1, "off_on"],
            ["accTrimRoll", "acc_trim_roll", -300, 300, "misc", true, 0, "int"],
            ["accTrimPitch", "acc_trim_pitch", -300, 300, "misc", true, 0, "int"],
        ]);
        expect(TRANSITION_SETTINGS.some((s) => s.name === "servo_lowpass_hz")).toBe(false);
        expect(TRANSITION_SETTINGS.some((s) => s.name === "vtol_level_pitch")).toBe(false);
        expect(TRANSITION_DEFAULTS).toMatchObject({
            mc2fwDelay: 0,
            mc2fwMotorFade: 0,
            mc2fwRollGain: 100,
            mc2fwYawMotorGain: 100,
            mc2fwYawServoGain: 100,
            mc2fwPitchGain: 100,
            mc2fwLiftComp: 0,
            fw2mcRollGain: 100,
            fw2mcYawMotorGain: 100,
            fw2mcYawServoGain: 100,
            fw2mcMinThrottle: 1000,
            transItermCarry: 100,
            transForceAngle: 1,
            tailFf: 20,
            tailIdle: 6,
            tailMax: 100,
            servoPwmRate: 50,
            flyawayDisarm: 1,
            accTrimRoll: 0,
            accTrimPitch: 0,
        });
    });

    it("keeps every default inside min..max", () => {
        for (const { min, max, defaultValue } of TRANSITION_SETTINGS) {
            expect(defaultValue).toBeGreaterThanOrEqual(min);
            expect(defaultValue).toBeLessThanOrEqual(max);
        }
    });

    it("parses numeric and OFF/ON lookup values from `get` CLI replies", () => {
        expect(parseTransitionValue(["vtol_mc2fw_delay_ms = 250 0 2000"], "vtol_mc2fw_delay_ms")).toBe(250);
        expect(parseTransitionValue(["  vtol_fw2mc_tilt_ms = 3000 0 3000"], "vtol_fw2mc_tilt_ms")).toBe(3000);
        expect(parseTransitionValue(["vtol_level_pitch = -35 -200 200"], "vtol_level_pitch")).toBe(-35);
        expect(parseTransitionValue(["runaway_takeoff_prevention = ON"], "runaway_takeoff_prevention", "off_on")).toBe(
            1,
        );
        expect(parseTransitionValue(["runaway_takeoff_prevention = OFF"], "runaway_takeoff_prevention", "off_on")).toBe(
            0,
        );
    });

    it("returns null for missing settings (unsupported firmware)", () => {
        expect(parseTransitionValue(["###ERROR : Invalid name"], "vtol_mc2fw_delay_ms")).toBeNull();
        expect(parseTransitionValue([], "vtol_mc2fw_delay_ms")).toBeNull();
        expect(parseTransitionValue(undefined, "vtol_mc2fw_delay_ms")).toBeNull();
        expect(
            parseTransitionValue(["runaway_takeoff_prevention = INVALID"], "runaway_takeoff_prevention", "off_on"),
        ).toBeNull();
        // A longer setting name must not match a shorter prefix query.
        expect(parseTransitionValue(["vtol_mc2fw_delay_ms = 5 0 2000"], "vtol_mc2fw_delay")).toBeNull();
    });

    it("parses all settings when the firmware exposes them", () => {
        const replies = {
            ...requiredReplies(),
            vtol_mc2fw_motor_fade_ms: reply("vtol_mc2fw_motor_fade_ms", 800),
            vtol_mc2fw_roll_gain: reply("vtol_mc2fw_roll_gain", 120),
            vtol_mc2fw_yaw_motor_gain: reply("vtol_mc2fw_yaw_motor_gain", 110),
            vtol_mc2fw_yaw_servo_gain: reply("vtol_mc2fw_yaw_servo_gain", 130),
            vtol_mc2fw_pitch_gain: reply("vtol_mc2fw_pitch_gain", 90),
            vtol_mc2fw_lift_comp: reply("vtol_mc2fw_lift_comp", 40),
            vtol_fw2mc_roll_gain: reply("vtol_fw2mc_roll_gain", 80),
            vtol_fw2mc_yaw_motor_gain: reply("vtol_fw2mc_yaw_motor_gain", 105),
            vtol_fw2mc_yaw_servo_gain: reply("vtol_fw2mc_yaw_servo_gain", 115),
            vtol_fw2mc_min_throttle: reply("vtol_fw2mc_min_throttle", 1320),
            vtol_trans_iterm_carry: reply("vtol_trans_iterm_carry", 85),
            vtol_trans_force_angle: lookupReply("vtol_trans_force_angle", "ON"),
            vtol_tail_ff: reply("vtol_tail_ff", 25),
            vtol_tail_idle: reply("vtol_tail_idle", 5),
            vtol_tail_max: reply("vtol_tail_max", 90),
            servo_pwm_rate: reply("servo_pwm_rate", 160),
            runaway_takeoff_prevention: lookupReply("runaway_takeoff_prevention", "OFF"),
            acc_trim_roll: reply("acc_trim_roll", 15),
            acc_trim_pitch: reply("acc_trim_pitch", -20),
        };
        const parsed = parseTransitionParams(replies);
        expect(parsed.params).toMatchObject({
            mc2fwMotorFade: 800,
            mc2fwRollGain: 120,
            mc2fwYawMotorGain: 110,
            mc2fwYawServoGain: 130,
            mc2fwPitchGain: 90,
            mc2fwLiftComp: 40,
            fw2mcRollGain: 80,
            fw2mcYawMotorGain: 105,
            fw2mcYawServoGain: 115,
            fw2mcMinThrottle: 1320,
            transItermCarry: 85,
            transForceAngle: 1,
            tailFf: 25,
            tailIdle: 5,
            tailMax: 90,
            servoPwmRate: 160,
            flyawayDisarm: 0,
            accTrimRoll: 15,
            accTrimPitch: -20,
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

    it("builds CLI set commands in setting order, serializing OFF/ON lookups and skipping unsupported keys", () => {
        const params = {
            mc2fwDelay: 100,
            fw2mcDelay: 200,
            mc2fwTilt: 500,
            fw2mcTilt: 0,
            mc2fwMotorDelay: 1500,
            mc2fwMotorFade: 800,
            transForceAngle: 1,
            tailFf: 20,
            flyawayDisarm: 0,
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
        const selected = buildTransitionSetCommands(
            params,
            new Set(["mc2fwMotorFade", "transForceAngle", "tailFf", "flyawayDisarm"]),
        );
        expect(selected).toEqual([
            "set vtol_mc2fw_motor_fade_ms = 800",
            "set vtol_trans_force_angle = ON",
            "set vtol_tail_ff = 20",
            "set runaway_takeoff_prevention = OFF",
        ]);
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

    it("labels the tab Y3VTOL and the misc section 기타/Other, with every page string translated to Korean", () => {
        expect(enMessages.tabTransitionTuning.message).toBe("Y3VTOL");
        expect(koMessages.tabTransitionTuning.message).toBe("Y3VTOL");
        expect(koMessages.transitionTuningServoSection.message).toBe("기타");
        expect(enMessages.transitionTuningServoSection.message).toBe("Other");
        const pageKeys = Object.keys(enMessages).filter(
            (key) => key === "tabTransitionTuning" || key.startsWith("transitionTuning"),
        );
        expect(pageKeys.length).toBeGreaterThan(0);
        for (const key of pageKeys) {
            expect(koMessages[key]?.message, key).toBeTruthy();
        }
    });
});
