// Y3 VTOL transition settings exposed by the firmware CLI (`settings.c`,
// PG_VTOL_CONFIG). These values control the tilt-servo delay/linear move when
// the active aircraft type changes between tricopter (MC) and airplane (FW).
// They are MASTER_VALUEs, shared by every PID profile, and have no MSP
// transport yet, so the Transition tab reads/writes them over the CLI session.

export const TRANSITION_SETTINGS = [
    { key: "mc2fwDelay", name: "vtol_mc2fw_delay_ms", min: 0, max: 2000 },
    { key: "fw2mcDelay", name: "vtol_fw2mc_delay_ms", min: 0, max: 2000 },
    { key: "mc2fwTilt", name: "vtol_mc2fw_tilt_ms", min: 0, max: 3000 },
    { key: "fw2mcTilt", name: "vtol_fw2mc_tilt_ms", min: 0, max: 3000 },
    { key: "mc2fwMotorDelay", name: "vtol_mc2fw_motor_delay_ms", min: 0, max: 5000 },
];

export const TRANSITION_DEFAULTS = Object.fromEntries(TRANSITION_SETTINGS.map(({ key }) => [key, 0]));

/**
 * Extract one setting value from `get <name>` CLI output
 * (e.g. `vtol_mc2fw_delay_ms = 250 0 2000`). Returns null when the firmware
 * does not report the setting (unsupported build) or reports an error.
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

/** Parse every transition setting from `get` replies keyed by CLI name. */
export function parseTransitionParams(repliesByName) {
    const params = {};
    for (const { key, name } of TRANSITION_SETTINGS) {
        const value = parseTransitionValue(repliesByName?.[name], name);
        if (value === null) {
            return null;
        }
        params[key] = value;
    }
    return params;
}

/** Build the CLI `set` commands that persist the given values on the FC. */
export function buildTransitionSetCommands(params) {
    return TRANSITION_SETTINGS.map(({ key, name }) => `set ${name} = ${params[key]}`);
}

/** True when any CLI reply line reports an error (the `###ERROR` prefix). */
export function hasCliError(lines) {
    return (lines ?? []).some((line) => String(line).startsWith("###ERROR"));
}
