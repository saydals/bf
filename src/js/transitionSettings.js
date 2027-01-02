// Y3 VTOL transition / M3 tail-motor / misc settings exposed by the
// firmware CLI (`settings.c`, PG_VTOL_CONFIG + PG_VTOL_TAIL_CONFIG +
// PG_VTOL_TRANS_CONFIG + PG_SERVO_CONFIG + PG_PID_CONFIG).
// They are MASTER_VALUEs, shared by every PID profile, and have no MSP
// transport yet, so the Y3VTOL tab reads/writes them over the CLI session.
//
// `optional` settings may be missing on older firmware (only the original five
// exist there); the tab must keep working without them.

/**
 * @typedef {Object} TransitionSetting
 * @property {string} key UI key
 * @property {string} name firmware CLI name
 * @property {number} min
 * @property {number} max
 * @property {"transition"|"tail"|"misc"} group
 * @property {boolean} optional true when older firmware may not expose it
 * @property {number} defaultValue
 * @property {"int"|"off_on"} [format] CLI value representation (default "int")
 */

/** @type {TransitionSetting[]} */
export const TRANSITION_SETTINGS = [
    {
        key: "mc2fwDelay",
        name: "vtol_mc2fw_delay_ms",
        min: 0,
        max: 2000,
        group: "transition",
        optional: false,
        defaultValue: 0,
    },
    {
        key: "fw2mcDelay",
        name: "vtol_fw2mc_delay_ms",
        min: 0,
        max: 2000,
        group: "transition",
        optional: false,
        defaultValue: 0,
    },
    {
        key: "mc2fwTilt",
        name: "vtol_mc2fw_tilt_ms",
        min: 0,
        max: 3000,
        group: "transition",
        optional: false,
        defaultValue: 0,
    },
    {
        key: "fw2mcTilt",
        name: "vtol_fw2mc_tilt_ms",
        min: 0,
        max: 3000,
        group: "transition",
        optional: false,
        defaultValue: 0,
    },
    {
        key: "mc2fwMotorDelay",
        name: "vtol_mc2fw_motor_delay_ms",
        min: 0,
        max: 5000,
        group: "transition",
        optional: false,
        defaultValue: 0,
    },
    {
        key: "mc2fwMotorFade",
        name: "vtol_mc2fw_motor_fade_ms",
        min: 0,
        max: 3000,
        group: "transition",
        optional: true,
        defaultValue: 0,
    },
    // PG_VTOL_TRANS_CONFIG: angle-based transition authority & stabilization
    {
        key: "mc2fwRollGain",
        name: "vtol_mc2fw_roll_gain",
        min: 0,
        max: 200,
        group: "transition",
        optional: true,
        defaultValue: 100,
    },
    {
        key: "mc2fwYawMotorGain",
        name: "vtol_mc2fw_yaw_motor_gain",
        min: 0,
        max: 200,
        group: "transition",
        optional: true,
        defaultValue: 100,
    },
    {
        key: "mc2fwYawServoGain",
        name: "vtol_mc2fw_yaw_servo_gain",
        min: 0,
        max: 200,
        group: "transition",
        optional: true,
        defaultValue: 100,
    },
    {
        key: "mc2fwPitchGain",
        name: "vtol_mc2fw_pitch_gain",
        min: 0,
        max: 200,
        group: "transition",
        optional: true,
        defaultValue: 100,
    },
    {
        key: "mc2fwLiftComp",
        name: "vtol_mc2fw_lift_comp",
        min: 0,
        max: 100,
        group: "transition",
        optional: true,
        defaultValue: 0,
    },
    {
        key: "fw2mcRollGain",
        name: "vtol_fw2mc_roll_gain",
        min: 0,
        max: 200,
        group: "transition",
        optional: true,
        defaultValue: 100,
    },
    {
        key: "fw2mcYawMotorGain",
        name: "vtol_fw2mc_yaw_motor_gain",
        min: 0,
        max: 200,
        group: "transition",
        optional: true,
        defaultValue: 100,
    },
    {
        key: "fw2mcYawServoGain",
        name: "vtol_fw2mc_yaw_servo_gain",
        min: 0,
        max: 200,
        group: "transition",
        optional: true,
        defaultValue: 100,
    },
    {
        key: "fw2mcMinThrottle",
        name: "vtol_fw2mc_min_throttle",
        min: 1000,
        max: 2000,
        group: "transition",
        optional: true,
        defaultValue: 1000,
    },
    {
        key: "transItermCarry",
        name: "vtol_trans_iterm_carry",
        min: 0,
        max: 100,
        group: "transition",
        optional: true,
        defaultValue: 100,
    },
    {
        key: "transForceAngle",
        name: "vtol_trans_force_angle",
        min: 0,
        max: 1,
        group: "transition",
        optional: true,
        defaultValue: 1,
        format: "off_on",
    },
    // PG_VTOL_TAIL_CONFIG: M3 independent hover control
    { key: "tailFf", name: "vtol_tail_ff", min: 0, max: 100, group: "tail", optional: true, defaultValue: 20 },
    { key: "tailIdle", name: "vtol_tail_idle", min: 0, max: 100, group: "tail", optional: true, defaultValue: 6 },
    { key: "tailMax", name: "vtol_tail_max", min: 0, max: 100, group: "tail", optional: true, defaultValue: 100 },
    // Misc (PG_SERVO_CONFIG + PG_PID_CONFIG + PG_ACCELEROMETER_CONFIG)
    {
        key: "servoPwmRate",
        name: "servo_pwm_rate",
        min: 50,
        max: 498,
        group: "misc",
        optional: true,
        defaultValue: 50,
    },
    {
        key: "flyawayDisarm",
        name: "runaway_takeoff_prevention",
        min: 0,
        max: 1,
        group: "misc",
        optional: true,
        defaultValue: 1,
        format: "off_on",
    },
    {
        key: "accTrimRoll",
        name: "acc_trim_roll",
        min: -300,
        max: 300,
        group: "misc",
        optional: true,
        defaultValue: 0,
    },
    {
        key: "accTrimPitch",
        name: "acc_trim_pitch",
        min: -300,
        max: 300,
        group: "misc",
        optional: true,
        defaultValue: 0,
    },
];

export const TRANSITION_DEFAULTS = Object.fromEntries(
    TRANSITION_SETTINGS.map(({ key, defaultValue }) => [key, defaultValue]),
);

/**
 * Extract one setting value from `get <name>` CLI output
 * (e.g. `vtol_mc2fw_delay_ms = 250 0 2000` or `runaway_takeoff_prevention = ON`).
 * Returns null when the firmware does not report the setting or reports an error.
 * @param {string[]} lines
 * @param {string} name
 * @param {"int"|"off_on"} [format]
 * @returns {number|null}
 */
export function parseTransitionValue(lines, name, format = "int") {
    if (format === "off_on") {
        const pattern = new RegExp(`^\\s*${name}\\s*=\\s*(ON|OFF|1|0)(?:\\s|$)`, "i");
        for (const line of lines ?? []) {
            const match = String(line).match(pattern);
            if (match) {
                const token = match[1].toUpperCase();
                return token === "ON" || token === "1" ? 1 : 0;
            }
        }
        return null;
    }

    const pattern = new RegExp(`^\\s*${name}\\s*=\\s*(-?\\d+)`);
    for (const line of lines ?? []) {
        const match = String(line).match(pattern);
        if (match) {
            return Number.parseInt(match[1], 10);
        }
    }
    return null;
}

/**
 * Parse every setting from `get` replies keyed by CLI name.
 * Returns null when a required setting is missing. Optional settings that the
 * firmware does not report are left out of `params` and `supported`.
 * @param {Record<string, string[]>} repliesByName
 * @returns {{ params: Record<string, number>, supported: Set<string> }|null}
 */
export function parseTransitionParams(repliesByName) {
    const params = {};
    const supported = new Set();
    for (const { key, name, optional, format } of TRANSITION_SETTINGS) {
        const value = parseTransitionValue(repliesByName?.[name], name, format);
        if (value === null) {
            if (optional) {
                continue;
            }
            return null;
        }
        params[key] = value;
        supported.add(key);
    }
    return { params, supported };
}

/**
 * Build the CLI `set` commands that persist the given values on the FC.
 * Only supported keys are emitted: `set` on an unknown name yields `###ERROR`
 * and would fail the whole save. Without `supportedKeys` every setting is used.
 * @param {Record<string, number>} params
 * @param {Set<string>|string[]} [supportedKeys]
 * @returns {string[]}
 */
export function buildTransitionSetCommands(params, supportedKeys) {
    const supported = supportedKeys ? new Set(supportedKeys) : null;
    return TRANSITION_SETTINGS.filter(({ key }) => !supported || supported.has(key)).map(({ key, name, format }) => {
        const serialized = format === "off_on" ? (params[key] ? "ON" : "OFF") : params[key];
        return `set ${name} = ${serialized}`;
    });
}

/** True when any CLI reply line reports an error (the `###ERROR` prefix). */
export function hasCliError(lines) {
    return (lines ?? []).some((line) => String(line).startsWith("###ERROR"));
}
