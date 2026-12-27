import { reactive } from "vue";
import { serial } from "@/js/serial";
import CONFIGURATOR from "@/js/data_storage";
import { TABS } from "@/js/gui";
import { reinitializeConnection } from "@/js/serial_backend";
import { useConnectionStore } from "@/stores/connection";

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

/**
 * @param {string} str
 * @returns {ArrayBuffer}
 */
function encodeAscii(str) {
    const buffer = new ArrayBuffer(str.length);
    const view = new Uint8Array(buffer);
    for (let i = 0; i < str.length; i++) {
        view[i] = str.charCodeAt(i);
    }
    return buffer;
}

/**
 * @param {string} str
 * @returns {Promise<void>}
 */
function sendRaw(str) {
    return new Promise((resolve) => {
        serial.send(encodeAscii(str), () => resolve());
    });
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run a sequence of CLI commands in a temporary CLI session.
 * Note: Exiting Betaflight/y3vtol/autopilot CLI always triggers an FC reboot,
 * so reinitializeConnection() is called after exit/save.
 * @param {string[]} commands
 * @param {{ save: boolean }} options
 * @returns {Promise<string>}
 */
async function runCliSession(commands, options) {
    const connectionStore = useConnectionStore();
    if (!CONFIGURATOR.connectionValid || !connectionStore.connectionValid) {
        throw new Error("Not connected to FC");
    }

    const prevCliRead = TABS.cli?.read;
    const prevCliActive = CONFIGURATOR.cliActive;
    const prevCliValid = CONFIGURATOR.cliValid;

    let captured = "";
    const decoder = new TextDecoder("ascii");

    const waitForPrompt = (timeoutMs = 2500) => {
        const start = Date.now();
        return new Promise((resolve) => {
            const check = () => {
                if (/\r?\n#\s*$/.test(captured) || captured.trimEnd().endsWith("#")) {
                    resolve(true);
                    return;
                }
                if (Date.now() - start >= timeoutMs) {
                    resolve(false);
                    return;
                }
                setTimeout(check, 40);
            };
            check();
        });
    };

    try {
        CONFIGURATOR.cliActive = true;
        CONFIGURATOR.cliValid = false;
        if (!TABS.cli) {
            TABS.cli = {};
        }
        TABS.cli.read = (info) => {
            if (info?.data) {
                captured += decoder.decode(new Uint8Array(info.data));
            }
        };

        // Enter CLI mode
        await sendRaw("#");
        const entered = await waitForPrompt(2500);
        if (!entered) {
            throw new Error("CLI 진입 시간 초과");
        }
        CONFIGURATOR.cliValid = true;

        const results = [];
        for (const cmd of commands) {
            captured = "";
            await sendRaw(`${cmd}\r`);
            await waitForPrompt(2500);
            results.push(captured);
        }

        // Exit or save (both reboot the FC in Betaflight/autopilot/y3vtol)
        captured = "";
        await sendRaw(options.save ? "save\r" : "exit\r");
        await wait(250);

        return results.join("\n");
    } finally {
        if (TABS.cli) {
            if (prevCliRead) {
                TABS.cli.read = prevCliRead;
            } else {
                delete TABS.cli.read;
            }
        }
        CONFIGURATOR.cliActive = prevCliActive;
        CONFIGURATOR.cliValid = prevCliValid;
        reinitializeConnection();
    }
}

/**
 * Run read-only CLI commands in non-interactive STX/ETX mode (`0x02` ... `0x03`).
 * Both `autopilot` and `y3vtol` support this mode (`cliEnter(port, false)`):
 * - Send `0x02` when MSP is idle -> FC replies with `0x02` ACK.
 * - Send commands terminated by `\r`.
 * - Send `0x03` -> FC replies with `0x03` ACK and calls `cliExitMode(false)` (NO reboot!).
 * Note: FC enforces a 2-second timeout from entry, so commands are sent in one batch.
 * @param {string[]} commands
 * @returns {Promise<string>}
 */
async function runNonInteractiveCliRead(commands) {
    const connectionStore = useConnectionStore();
    if (!CONFIGURATOR.connectionValid || !connectionStore.connectionValid) {
        throw new Error("Not connected to FC");
    }

    const prevCliRead = TABS.cli?.read;
    const prevCliActive = CONFIGURATOR.cliActive;
    const prevCliValid = CONFIGURATOR.cliValid;

    let rawBytes = [];
    let gotStxAck = false;
    let gotEtxAck = false;

    const waitForCondition = (predicate, timeoutMs = 1500) => {
        const start = Date.now();
        return new Promise((resolve) => {
            const check = () => {
                if (predicate()) {
                    resolve(true);
                    return;
                }
                if (Date.now() - start >= timeoutMs) {
                    resolve(false);
                    return;
                }
                setTimeout(check, 20);
            };
            check();
        });
    };

    try {
        CONFIGURATOR.cliActive = true;
        CONFIGURATOR.cliValid = false;
        if (!TABS.cli) {
            TABS.cli = {};
        }
        TABS.cli.read = (info) => {
            if (!info?.data) {
                return;
            }
            const chunk = new Uint8Array(info.data);
            for (let i = 0; i < chunk.length; i++) {
                const byte = chunk[i];
                if (byte === 0x02) {
                    gotStxAck = true;
                } else if (byte === 0x03) {
                    gotEtxAck = true;
                } else {
                    rawBytes.push(byte);
                }
            }
        };

        // Enter non-interactive CLI mode (STX = 0x02)
        await new Promise((resolve) => {
            serial.send(new Uint8Array([0x02]).buffer, () => resolve());
        });

        const entered = await waitForCondition(() => gotStxAck, 1000);
        if (!entered) {
            throw new Error("비대화형 CLI(STX) 진입 응답 시간 초과");
        }
        CONFIGURATOR.cliValid = true;

        // Send all read commands separated by CR
        const payload = `${commands.join("\r")}\r`;
        await sendRaw(payload);

        // Give firmware time to flush command output before sending ETX (0x03)
        await wait(250);
        await new Promise((resolve) => {
            serial.send(new Uint8Array([0x03]).buffer, () => resolve());
        });

        await waitForCondition(() => gotEtxAck, 800);

        return new TextDecoder("ascii").decode(new Uint8Array(rawBytes));
    } finally {
        if (TABS.cli) {
            if (prevCliRead) {
                TABS.cli.read = prevCliRead;
            } else {
                delete TABS.cli.read;
            }
        }
        CONFIGURATOR.cliActive = prevCliActive;
        CONFIGURATOR.cliValid = prevCliValid;
    }
}

export function useCliPassthrough() {
    /**
     * Read `mmix` and `resource` from FC via non-interactive STX/ETX CLI mode.
     * Does NOT reboot the FC.
     */
    const readMixerAndResources = async () => {
        cliMixerState.loading = true;
        cliMixerState.error = null;
        try {
            const output = await runNonInteractiveCliRead(["mmix", "resource"]);
            const motorMixerRules = parseMmixOutput(output);
            const { motorResources, servoResources } = parseResourceOutput(output);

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
     * Save motor mixer rules (`mmix`) via CLI and reboot FC.
     * Rules with throttle === 0 at the tail are omitted after `mmix reset`.
     * @param {MotorMixRule[]} rules
     */
    const saveMotorMixer = async (rules) => {
        cliMixerState.saving = true;
        cliMixerState.error = null;
        try {
            const commands = ["mmix reset"];
            const sorted = [...rules].sort((a, b) => a.index - b.index);
            for (const rule of sorted) {
                if (rule.throttle === 0) {
                    break;
                }
                const fmt = (n) => Number(n.toFixed(3)).toString();
                commands.push(
                    `mmix ${rule.index} ${fmt(rule.throttle)} ${fmt(rule.roll)} ${fmt(rule.pitch)} ${fmt(rule.yaw)}`,
                );
            }
            await runCliSession(commands, { save: true });
            cliMixerState.motorMixerRules = sorted.filter((r) => r.throttle !== 0);
            cliMixerState.loaded = true;
        } catch (err) {
            cliMixerState.error = err instanceof Error ? err.message : String(err);
            throw err;
        } finally {
            cliMixerState.saving = false;
        }
    };

    /**
     * Clear custom motor mixer (`mmix reset`) via CLI and reboot FC.
     */
    const resetMotorMixer = async () => {
        cliMixerState.saving = true;
        cliMixerState.error = null;
        try {
            await runCliSession(["mmix reset"], { save: true });
            cliMixerState.motorMixerRules = [];
            cliMixerState.loaded = true;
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
