// Fixed-output test for a single servo (Servos tab).
//
// The firmware always clamps the final servo pulse to the servo's
// [min, max] range, so sending min = middle = max = <value> through the
// normal live servo-configuration update pins that servo's output at
// <value> regardless of the live RC/mixer input. Releasing the test sends
// the servo's real min/middle/max again. Nothing is written to EEPROM, so
// the override only lives in the FC's RAM until released (or reboot).
//
// Toggle rules (per servo): pressing the active position releases it,
// pressing another position replaces it.

export const SERVO_FIXED_POSITIONS = [
    { key: "min", labelKey: "servosMin" },
    { key: "middle", labelKey: "servosMid" },
    { key: "max", labelKey: "servosMax" },
];

/**
 * Next fixed-test state for one servo after pressing `pressed`:
 * pressing the active position releases it, otherwise it becomes active.
 * @param {string|null} current
 * @param {string} pressed
 * @returns {string|null}
 */
export function nextFixedServoTest(current, pressed) {
    return current === pressed ? null : pressed;
}

/**
 * Immutable toggle of one servo's entry in the per-servo fixed-test list.
 * @param {(string|null)[]} currentList
 * @param {number} index servo index (0-based)
 * @param {string} pressed fixed-test position key
 * @returns {(string|null)[]}
 */
export function applyFixedServoTestToggle(currentList, index, pressed) {
    const next = [...currentList];
    next[index] = nextFixedServoTest(currentList[index] ?? null, pressed);
    return next;
}

/**
 * Servo config to send live while a fixed test may be active: with a test
 * position selected, min/middle/max all collapse to that position's value;
 * without one, the servo's real values are sent unchanged.
 * @param {{min: number, middle: number, max: number}} config
 * @param {string|null} fixedTest
 * @returns {{min: number, middle: number, max: number}}
 */
export function resolveServoLiveConfig(config, fixedTest) {
    if (!fixedTest) {
        return { min: config.min, middle: config.middle, max: config.max };
    }
    const value = fixedTest === "middle" ? config.middle : config[fixedTest];
    return { min: value, middle: value, max: value };
}
