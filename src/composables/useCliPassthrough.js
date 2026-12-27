import { reactive } from "vue";
import CONFIGURATOR from "@/js/data_storage";
import { useConnectionStore } from "@/stores/connection";
import { send as sendCli, saveAndReconnect } from "@/composables/useMspCliSession";

/**
 * @typedef {Object} MotorMixRule
 * @property {number} index
 * @property {number} throttle
 * @property {number} roll
 * @property {number} pitch
 * @property {number} yaw
 */

export const cliMixerState = reactive({
    loaded: false,
    loading: false,
    saving: false,
    error: null,
    /** @type {Record<number, string>} 1-based MOTOR index -> pin (e.g. "B00") or "NONE" */
    motorResources: {},
    /** @type {Record<number, string>} 1-based SERVO index -> pin (e.g. "B06") or "NONE" */
    servoResources: {},
    resourcesLoaded: false,
    /** @type {MotorMixRule[]} */
    motorMixerRules: [],
});

/**
 * Reset cached CLI mixer/resource data (call on disconnect or full reload).
 */
export function resetCliMixerState() {
    cliMixerState.loaded = false;
    cliMixerState.loading = false;
    cliMixerState.saving = false;
    cliMixerState.error = null;
    cliMixerState.motorResources = {};
    cliMixerState.servoResources = {};
    cliMixerState.resourcesLoaded = false;
    cliMixerState.motorMixerRules = [];
}

/**
 * Parse `mmix` CLI output lines into MotorMixRule entries.
 * Format: `mmix <index> <throttle> <roll> <pitch> <yaw>`
 * @param {string} output
 * @returns {MotorMixRule[]}
 */
export function parseMmixOutput(output) {
    /** @type {MotorMixRule[]} */
    const rules = [];
    const regex =
        /^mmix\s+(\d+)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s*$/gm;
    let match;
    while ((match = regex.exec(output)) !== null) {
        rules.push({
            index: Number.parseInt(match[1], 10),
            throttle: Number.parseFloat(match[2]),
            roll: Number.parseFloat(match[3]),
            pitch: Number.parseFloat(match[4]),
            yaw: Number.parseFloat(match[5]),
        });
    }
    return rules.sort((a, b) => a.index - b.index);
}

/**
 * Parse `resource` CLI output lines for MOTOR and SERVO pin assignments.
 * Format: `resource MOTOR 1 B00` or `resource SERVO 1 NONE`
 * @param {string} output
 * @returns {{ motorResources: Record<number, string>, servoResources: Record<number, string> }}
 */
export function parseResourceOutput(output) {
    /** @type {Record<number, string>} */
    const motorResources = {};
    /** @type {Record<number, string>} */
    const servoResources = {};
    const regex = /^resource\s+(MOTOR|SERVO)\s+(\d+)\s+(\S+)\s*$/gim;
    let match;
    while ((match = regex.exec(output)) !== null) {
        const type = match[1].toUpperCase();
        const index = Number.parseInt(match[2], 10);
        const pin = match[3].toUpperCase();
        if (type === "MOTOR") {
            motorResources[index] = pin;
        } else if (type === "SERVO") {
            servoResources[index] = pin;
        }
    }
    return { motorResources, servoResources };
}

function ensureConnected() {
    const connectionStore = useConnectionStore();
    if (!CONFIGURATOR.connectionValid || !connectionStore.connectionValid) {
        throw new Error("FC에 연결되어 있지 않습니다.");
    }
}

export function useCliPassthrough() {
    /**
     * Read `mmix` and `resource` from FC via MSP.send_cli_command (STX/ETX non-interactive CLI).
     * Does NOT reboot the FC.
     */
    const readMixerAndResources = async () => {
        ensureConnected();
        cliMixerState.loading = true;
        cliMixerState.error = null;
        try {
            const mmixLines = await sendCli("mmix", { timeoutMs: 2500 });
            const resourceLines = await sendCli("resource", { timeoutMs: 3000 });

            const motorMixerRules = parseMmixOutput(mmixLines.join("\n"));
            const { motorResources, servoResources } = parseResourceOutput(resourceLines.join("\n"));

            cliMixerState.motorMixerRules = motorMixerRules;
            cliMixerState.motorResources = motorResources;
            cliMixerState.servoResources = servoResources;
            cliMixerState.resourcesLoaded =
                Object.keys(motorResources).length > 0 || Object.keys(servoResources).length > 0;
            cliMixerState.loaded = true;

            return { motorMixerRules, motorResources, servoResources };
        } catch (err) {
            cliMixerState.error = err instanceof Error ? err.message : String(err);
            throw err;
        } finally {
            cliMixerState.loading = false;
        }
    };

    /**
     * Save motor mixer rules (`mmix`) via MSP.send_cli_command and reboot FC.
     * Rules with throttle === 0 at the tail are omitted after `mmix reset`.
     * @param {MotorMixRule[]} rules
     */
    const saveMotorMixer = async (rules) => {
        ensureConnected();
        cliMixerState.saving = true;
        cliMixerState.error = null;
        try {
            await sendCli("mmix reset", { timeoutMs: 2500 });
            const sorted = [...rules].sort((a, b) => a.index - b.index);
            for (const rule of sorted) {
                if (rule.throttle === 0) {
                    break;
                }
                const fmt = (n) => Number(n.toFixed(3)).toString();
                await sendCli(
                    `mmix ${rule.index} ${fmt(rule.throttle)} ${fmt(rule.roll)} ${fmt(rule.pitch)} ${fmt(rule.yaw)}`,
                    { timeoutMs: 2500 },
                );
            }
            cliMixerState.motorMixerRules = sorted.filter((r) => r.throttle !== 0);
            cliMixerState.loaded = true;

            const result = await saveAndReconnect();
            if (!result.ok && result.error) {
                throw result.error;
            }
        } catch (err) {
            cliMixerState.error = err instanceof Error ? err.message : String(err);
            throw err;
        } finally {
            cliMixerState.saving = false;
        }
    };

    /**
     * Clear custom motor mixer (`mmix reset`) via MSP.send_cli_command and reboot FC.
     */
    const resetMotorMixer = async () => {
        ensureConnected();
        cliMixerState.saving = true;
        cliMixerState.error = null;
        try {
            await sendCli("mmix reset", { timeoutMs: 2500 });
            cliMixerState.motorMixerRules = [];
            cliMixerState.loaded = true;

            const result = await saveAndReconnect();
            if (!result.ok && result.error) {
                throw result.error;
            }
        } catch (err) {
            cliMixerState.error = err instanceof Error ? err.message : String(err);
            throw err;
        } finally {
            cliMixerState.saving = false;
        }
    };

    /**
     * Check whether a 1-based MOTOR pin physically exists according to cached `resource`.
     * Returns true if `resource` has not been loaded yet (fail-open so UI stays usable).
     * @param {number} motorNumber1Based
     * @returns {boolean}
     */
    const isMotorResourceAvailable = (motorNumber1Based) => {
        if (!cliMixerState.resourcesLoaded) {
            return true;
        }
        const pin = cliMixerState.motorResources[motorNumber1Based];
        return Boolean(pin && pin !== "NONE");
    };

    /**
     * Check whether a 1-based SERVO pin physically exists according to cached `resource`.
     * Returns true if `resource` has not been loaded yet (fail-open so UI stays usable).
     * @param {number} servoNumber1Based
     * @returns {boolean}
     */
    const isServoResourceAvailable = (servoNumber1Based) => {
        if (!cliMixerState.resourcesLoaded) {
            return true;
        }
        const pin = cliMixerState.servoResources[servoNumber1Based];
        return Boolean(pin && pin !== "NONE");
    };

    return {
        cliMixerState,
        resetCliMixerState,
        readMixerAndResources,
        saveMotorMixer,
        resetMotorMixer,
        isMotorResourceAvailable,
        isServoResourceAvailable,
    };
}
