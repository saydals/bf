/**
 * Rescue Tuning <-> PID Profile 3 mapping.
 *
 * The custom fixed-wing firmware (autopilot) repurposes PID Profile 3 as the
 * GPS Rescue parameter store (see firmware README section 2.4 and
 * flight/gps_rescue.c updateRescueParams()). These helpers convert between
 * the rescue-facing values shown in the Rescue Tuning tab and the raw
 * PID Profile 3 slots (P/I/D, feedforward F, d_min) that MSP writes.
 *
 * Axis indexes follow firmware pid.h: PID_ROLL=0, PID_PITCH=1, PID_YAW=2.
 */

export const RESCUE_PROFILE_INDEX = 2; // 0-based: Profile 3

export const AXIS_ROLL = 0;
export const AXIS_PITCH = 1;
export const AXIS_YAW = 2;

function clamp(value, min, max) {
    const num = Number(value);
    if (!Number.isFinite(num)) {
        return min;
    }
    return Math.min(max, Math.max(min, num));
}

/**
 * Firmware convertPidToPitchDeg(): pitchDeg = constrain(100 - pid, -75, 60),
 * with the PID input first constrained to 0..250.
 */
export function pidToPitchDeg(pid) {
    const clamped = clamp(pid, 0, 250);
    return clamp(100 - clamped, -75, 60);
}

/**
 * Pitch values below 100 convert to a positive (nose-down/descent) pitch
 * angle; 100 is level flight (0°). Used to warn on descent pitch inputs.
 */
export function isDescentPitch(pid) {
    const value = Number(pid);
    return Number.isFinite(value) && value < 100;
}

/** Inverse of pidToPitchDeg for UI input: pid = clamp(100 - deg, 0, 250). */
export function pitchDegToPid(deg) {
    return Math.round(clamp(100 - Number(deg), 0, 250));
}

/**
 * Default rescue values. Pitch fields are stored as raw Profile 3 PID values
 * (README table 2.4 lists them as 100, i.e. 0 degrees after conversion).
 * Gain fields are stored as the raw PID/advanced integers.
 */
export const RESCUE_DEFAULTS = {
    // ROLL axis
    bankGain: 30,
    bankPitchGain: 30,
    bankYawGain: 30,
    shuttleCount: 1,
    shuttleDistance: 80,
    // PITCH axis
    ascendPitch: 100,
    midPitch: 100,
    landingPitch: 100,
    altHoldGain: 25,
    landingSpeed: 4,
    // YAW axis
    sbankGain: 15,
    sbankPitchGain: 15,
    descentAlt: 30,
    landingAlt: 2,
    headingYawGain: 30,
};

/**
 * Read rescue-facing values from a Profile 3 snapshot.
 * `pids` is FC.PIDS (axis -> [P, I, D]); `advanced` is FC.ADVANCED_TUNING
 * (feedforwardRoll/Pitch/Yaw = pid[].F, dMaxRoll/Pitch/Yaw = d_min[]).
 */
export function readRescueParams(pids, advanced) {
    const roll = pids?.[AXIS_ROLL] ?? [0, 0, 0];
    const pitch = pids?.[AXIS_PITCH] ?? [0, 0, 0];
    const yaw = pids?.[AXIS_YAW] ?? [0, 0, 0];
    const adv = advanced ?? {};

    return {
        bankGain: clamp(roll[0], 0, 250),
        bankPitchGain: clamp(roll[1], 0, 250),
        bankYawGain: clamp(roll[2], 0, 250),
        shuttleCount: clamp(adv.dMaxRoll ?? 0, 0, 255),
        shuttleDistance: clamp(adv.feedforwardRoll ?? 0, 0, 65535),

        ascendPitch: clamp(pitch[0], 0, 250),
        midPitch: clamp(pitch[1], 0, 250),
        landingPitch: clamp(pitch[2], 0, 250),
        altHoldGain: clamp(adv.feedforwardPitch ?? 0, 0, 250),
        landingSpeed: clamp(adv.dMaxPitch ?? 0, 0, 255),

        sbankGain: clamp(yaw[0], 0, 250),
        sbankPitchGain: clamp(yaw[1], 0, 250),
        descentAlt: clamp(yaw[2], 0, 250),
        landingAlt: clamp(adv.dMaxYaw ?? 0, 0, 255),
        headingYawGain: clamp(adv.feedforwardYaw ?? 0, 0, 250),
    };
}

/**
 * Write rescue-facing values into Profile 3 slots (mutates `pids`/`advanced`
 * in place so the existing MSP crunch paths can send them unchanged).
 * Mirrors firmware updateRescueParams() scaling exactly.
 */
export function applyRescueParams(pids, advanced, params) {
    if (!pids?.[AXIS_ROLL] || !pids?.[AXIS_PITCH] || !pids?.[AXIS_YAW] || !advanced) {
        return;
    }

    // ROLL: bankGain x0.01 / bankPitchGain /100 / bankYawGain /50, shuttle F + d_min
    pids[AXIS_ROLL][0] = Math.round(clamp(params.bankGain, 0, 250));
    pids[AXIS_ROLL][1] = Math.round(clamp(params.bankPitchGain, 0, 250));
    pids[AXIS_ROLL][2] = Math.round(clamp(params.bankYawGain, 0, 250));
    advanced.feedforwardRoll = Math.round(clamp(params.shuttleDistance, 0, 65535));
    advanced.dMaxRoll = Math.round(clamp(params.shuttleCount, 0, 255));

    // PITCH: pitch PID slots hold raw values (converted to degrees in firmware).
    // altHoldGain is the raw F value (firmware divides by 10 internally),
    // landingSpeed d_min: 1 input = 1 m/s
    pids[AXIS_PITCH][0] = Math.round(clamp(params.ascendPitch, 0, 250));
    pids[AXIS_PITCH][1] = Math.round(clamp(params.midPitch, 0, 250));
    pids[AXIS_PITCH][2] = Math.round(clamp(params.landingPitch, 0, 250));
    advanced.feedforwardPitch = Math.round(clamp(params.altHoldGain, 0, 250));
    advanced.dMaxPitch = Math.round(clamp(params.landingSpeed, 0, 255));

    // YAW: sbankGain x0.01 / sbankPitchGain /100, descentAlt D slot.
    // headingYawGain is the raw F value (firmware divides by 100 internally),
    // landingAlt d_min
    pids[AXIS_YAW][0] = Math.round(clamp(params.sbankGain, 0, 250));
    pids[AXIS_YAW][1] = Math.round(clamp(params.sbankPitchGain, 0, 250));
    pids[AXIS_YAW][2] = Math.round(clamp(params.descentAlt, 0, 250));
    advanced.feedforwardYaw = Math.round(clamp(params.headingYawGain, 0, 250));
    advanced.dMaxYaw = Math.round(clamp(params.landingAlt, 0, 255));
}
