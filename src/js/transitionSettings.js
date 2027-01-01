// Y3 VTOL transition / M3 tail-motor / servo settings exposed by the
// firmware CLI (`settings.c`, PG_VTOL_CONFIG + PG_VTOL_TAIL_CONFIG +
// PG_SERVO_CONFIG). The transition values control the tilt-servo
// delay/linear move when the active aircraft type changes between
// tricopter (MC) and airplane (FW); the tail values control the M3 rear
// motor (fade-out after MC->FW and independent hover control); the servo
// values control the shared servo output rate / low-pass filter.
// They are MASTER_VALUEs, shared by every PID profile, and have no MSP
// transport yet, so the Transition tab reads/writes them over the CLI session.
//
// `optional` settings may be missing on older firmware (only the original five
// exist there); the tab must keep working without them.

/**
 * @typedef {Object} TransitionSetting
 * @property {string} key UI key
 * @property {string} name firmware CLI name
 * @property {number} min
 * @property {number} max
 * @property {"transition"|"tail"|"servo"} group
 * @property {boolean} optional true when older firmware may not expose it
 * @property {number} defaultValue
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
    { key: "tailFf", name: "vtol_tail_ff", min: 0, max: 100, group: "tail", optional: true, defaultValue: 20 },
    { key: "tailIdle", name: "vtol_tail_idle", min: 0, max: 100, group: "tail", optional: true, defaultValue: 6 },
    { key: "tailMax", name: "vtol_tail_max", min: 0, max: 100, group: "tail", optional: true, defaultValue: 100 },
    {
        key: "levelPitch",
        name: "vtol_level_pitch",
        min: -200,
        max: 200,
        group: "tail",
        optional: true,
        defaultValue: 0,
    },
    // PG_SERVO_CONFIG: one rate shared by every servo output (firmware
    // servos.c default 50 Hz, settings.c range 50-498).
    {
        key: "servoPwmRate",
        name: "servo_pwm_rate",
        min: 50,
        max: 498,
        group: "servo",
        optional: true,
        defaultValue: 50,
    },
    {
        key: "servoLowpassHz",
        name: "servo_lowpass_hz",
        min: 0,
        max: 400,
        group: "servo",
        optional: true,
        defaultValue: 0,
    },
];

export const TRANSITION_DEFAULTS = Object.fromEntries(
    TRANSITION_SETTINGS.map(({ key, defaultValue }) => [key, defaultValue]),
);

/**
 * Extract one setting value from `get <name>` CLI output
 * (e.g. `vtol_mc2fw_delay_ms = 250 0 2000`). Returns null when the firmware
 * does not report the setting (unsupported build) or reports an error.
 * @param {string[]} lines
 * @param {string} name
 * @returns {number|null}
 */
export function parseTransitionValue(lines, name) {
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
    for (const { key, name, optional } of TRANSITION_SETTINGS) {
        const value = parseTransitionValue(repliesByName?.[name], name);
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
    return TRANSITION_SETTINGS.filter(({ key }) => !supported || supported.has(key)).map(
        ({ key, name }) => `set ${name} = ${params[key]}`,
    );
}

/** True when any CLI reply line reports an error (the `###ERROR` prefix). */
export function hasCliError(lines) {
    return (lines ?? []).some((line) => String(line).startsWith("###ERROR"));
}
