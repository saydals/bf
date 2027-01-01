<template>
    <BaseTab tab-name="transition_tuning">
        <div class="content_wrapper">
            <div class="tab_title">{{ $t("tabTransitionTuning") }}</div>

            <div v-if="loadError" class="mb-4 rounded-lg border-2 border-error/50 bg-error/10 p-3 text-sm">
                {{ loadError }}
            </div>
            <div v-else-if="loading" class="mb-4 text-sm text-dimmed">{{ $t("transitionTuningLoading") }}</div>

            <UiBox :title="$t('transitionTuningNoticeTitle')" type="warning" class="mb-4">
                <p class="text-sm whitespace-pre-line">{{ $t("transitionTuningNotice") }}</p>
            </UiBox>

            <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <!-- Tricopter -> Airplane -->
                <UiBox :title="$t('transitionTuningMc2fwSection')" type="neutral">
                    <SettingRow :label="$t('transitionTuningMc2fwDelay')" :help="$t('transitionTuningMc2fwDelayHelp')">
                        <UInputNumber
                            v-model="params.mc2fwDelay"
                            size="xs"
                            orientation="vertical"
                            class="w-24"
                            :min="0"
                            :max="limits.mc2fwDelay.max"
                            :step="10"
                            :disabled="!loaded"
                        />
                    </SettingRow>
                    <SettingRow :label="$t('transitionTuningMc2fwTilt')" :help="$t('transitionTuningMc2fwTiltHelp')">
                        <UInputNumber
                            v-model="params.mc2fwTilt"
                            size="xs"
                            orientation="vertical"
                            class="w-24"
                            :min="0"
                            :max="limits.mc2fwTilt.max"
                            :step="10"
                            :disabled="!loaded"
                        />
                    </SettingRow>
                    <SettingRow
                        :label="$t('transitionTuningMc2fwMotorDelay')"
                        :help="$t('transitionTuningMc2fwMotorDelayHelp')"
                    >
                        <UInputNumber
                            v-model="params.mc2fwMotorDelay"
                            size="xs"
                            orientation="vertical"
                            class="w-24"
                            :min="0"
                            :max="limits.mc2fwMotorDelay.max"
                            :step="50"
                            :disabled="!loaded"
                        />
                    </SettingRow>
                    <SettingRow
                        v-if="supportedKeys.has('mc2fwMotorFade')"
                        :label="$t('transitionTuningMc2fwMotorFade')"
                        :help="$t('transitionTuningMc2fwMotorFadeHelp')"
                    >
                        <UInputNumber
                            v-model="params.mc2fwMotorFade"
                            size="xs"
                            orientation="vertical"
                            class="w-24"
                            :min="limits.mc2fwMotorFade.min"
                            :max="limits.mc2fwMotorFade.max"
                            :step="50"
                            :disabled="!loaded"
                        />
                    </SettingRow>
                </UiBox>

                <!-- Airplane -> Tricopter -->
                <UiBox :title="$t('transitionTuningFw2mcSection')" type="neutral">
                    <SettingRow :label="$t('transitionTuningFw2mcDelay')" :help="$t('transitionTuningFw2mcDelayHelp')">
                        <UInputNumber
                            v-model="params.fw2mcDelay"
                            size="xs"
                            orientation="vertical"
                            class="w-24"
                            :min="0"
                            :max="limits.fw2mcDelay.max"
                            :step="10"
                            :disabled="!loaded"
                        />
                    </SettingRow>
                    <SettingRow :label="$t('transitionTuningFw2mcTilt')" :help="$t('transitionTuningFw2mcTiltHelp')">
                        <UInputNumber
                            v-model="params.fw2mcTilt"
                            size="xs"
                            orientation="vertical"
                            class="w-24"
                            :min="0"
                            :max="limits.fw2mcTilt.max"
                            :step="10"
                            :disabled="!loaded"
                        />
                    </SettingRow>
                </UiBox>

                <!-- M3 tail motor (tricopter hover) -->
                <UiBox :title="$t('transitionTuningTailSection')" type="neutral">
                    <UiBox type="warning" class="mb-2">
                        <p class="text-sm whitespace-pre-line">{{ $t("transitionTuningTailWarning") }}</p>
                    </UiBox>
                    <p v-if="!tailSupported" class="text-sm text-dimmed">
                        {{ $t("transitionTuningOptionUnsupported") }}
                    </p>
                    <template v-else>
                        <SettingRow v-for="row in tailRows" :key="row.key" :label="$t(row.label)" :help="$t(row.help)">
                            <UInputNumber
                                v-model="params[row.key]"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits[row.key].min"
                                :max="limits[row.key].max"
                                :step="row.step"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                        <p v-if="tailRangeInvalid" class="text-sm text-error">
                            {{ $t("transitionTuningTailRangeInvalid") }}
                        </p>
                    </template>
                </UiBox>

                <!-- Servos (shared PWM rate) -->
                <UiBox :title="$t('transitionTuningServoSection')" type="neutral">
                    <p v-if="!servoSupported" class="text-sm text-dimmed">
                        {{ $t("transitionTuningServoUnsupported") }}
                    </p>
                    <template v-else>
                        <SettingRow
                            :label="$t('transitionTuningServoPwmRate')"
                            :help="$t('transitionTuningServoPwmRateHelp')"
                        >
                            <UInputNumber
                                v-model="params.servoPwmRate"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits.servoPwmRate.min"
                                :max="limits.servoPwmRate.max"
                                :step="10"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                    </template>
                </UiBox>

                <!-- Yaw PID cutoffs (active PID profile only) -->
                <UiBox :title="$t('transitionTuningYawFilterSection')" type="neutral">
                    <UiBox type="warning" class="mb-2">
                        <p class="text-sm whitespace-pre-line">{{ $t("transitionTuningYawFilterProfileNote") }}</p>
                    </UiBox>
                    <p v-if="!yawFilterSupported" class="text-sm text-dimmed">
                        {{ $t("transitionTuningYawFilterUnsupported") }}
                    </p>
                    <template v-else>
                        <SettingRow
                            v-if="supportedKeys.has('yawGyroCutoff')"
                            :label="$t('transitionTuningYawGyroCutoff')"
                            :help="$t('transitionTuningYawGyroCutoffHelp')"
                        >
                            <UInputNumber
                                v-model="params.yawGyroCutoff"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits.yawGyroCutoff.min"
                                :max="limits.yawGyroCutoff.max"
                                :step="5"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                        <SettingRow
                            v-if="supportedKeys.has('yawErrorCutoff')"
                            :label="$t('transitionTuningYawErrorCutoff')"
                            :help="$t('transitionTuningYawErrorCutoffHelp')"
                        >
                            <UInputNumber
                                v-model="params.yawErrorCutoff"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits.yawErrorCutoff.min"
                                :max="limits.yawErrorCutoff.max"
                                :step="5"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                        <SettingRow
                            v-if="supportedKeys.has('yawItermRelaxCutoff')"
                            :label="$t('transitionTuningYawItermRelaxCutoff')"
                            :help="$t('transitionTuningYawItermRelaxCutoffHelp')"
                        >
                            <UInputNumber
                                v-model="params.yawItermRelaxCutoff"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits.yawItermRelaxCutoff.min"
                                :max="limits.yawItermRelaxCutoff.max"
                                :step="1"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                        <SettingRow
                            v-if="supportedKeys.has('yawItermRelaxLevel')"
                            :label="$t('transitionTuningYawItermRelaxLevel')"
                            :help="$t('transitionTuningYawItermRelaxLevelHelp')"
                        >
                            <UInputNumber
                                v-model="params.yawItermRelaxLevel"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits.yawItermRelaxLevel.min"
                                :max="limits.yawItermRelaxLevel.max"
                                :step="1"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                        <UButton
                            size="xs"
                            variant="soft"
                            class="mt-2"
                            :disabled="!loaded || saving"
                            @click="resetYawFilterDefaults"
                        >
                            {{ $t("transitionTuningYawDefaults") }}
                        </UButton>
                    </template>
                </UiBox>
            </div>

            <div class="content_toolbar toolbar_fixed_bottom flex items-center gap-2">
                <UButton
                    :label="$t('pidTuningButtonRefresh')"
                    :disabled="!dirty || saving"
                    variant="soft"
                    @click="refresh"
                />
                <UButton :label="$t('save')" :disabled="!dirty || saving || tailRangeInvalid" @click="save" />
            </div>
        </div>
    </BaseTab>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from "vue";
import BaseTab from "./BaseTab.vue";
import UiBox from "../elements/UiBox.vue";
import SettingRow from "../elements/SettingRow.vue";
import GUI from "@/js/gui";
import { gui_log } from "@/js/gui_log";
import { i18n } from "@/js/localization";
import { send as sendCli, saveAndReconnect, cancelScheduledReconnect } from "@/composables/useMspCliSession";
import {
    TRANSITION_SETTINGS,
    TRANSITION_DEFAULTS,
    parseTransitionParams,
    buildTransitionSetCommands,
    hasCliError,
} from "@/js/transitionSettings";

const CLI_TIMEOUT_MS = 5000;

const loading = ref(true);
const loaded = ref(false);
const saving = ref(false);
const loadError = ref("");
const params = reactive({ ...TRANSITION_DEFAULTS });
const supportedKeys = ref(new Set());
const baseline = ref("");
let mounted = true;

const limits = Object.fromEntries(TRANSITION_SETTINGS.map(({ key, min, max }) => [key, { min, max }]));
const tailRows = [
    { key: "tailFf", label: "transitionTuningTailFf", help: "transitionTuningTailFfHelp", step: 1 },
    { key: "tailIdle", label: "transitionTuningTailIdle", help: "transitionTuningTailIdleHelp", step: 1 },
    { key: "tailMax", label: "transitionTuningTailMax", help: "transitionTuningTailMaxHelp", step: 1 },
    { key: "levelPitch", label: "transitionTuningTailPitch", help: "transitionTuningTailPitchHelp", step: 1 },
];

const tailSupported = computed(() =>
    TRANSITION_SETTINGS.filter((s) => s.group === "tail").every((s) => supportedKeys.value.has(s.key)),
);
const servoSupported = computed(() => supportedKeys.value.has("servoPwmRate"));
// The yaw filter box is keyed on the gyro cutoff; each row additionally
// checks its own key so partial firmware support degrades gracefully.
const yawFilterSupported = computed(() => supportedKeys.value.has("yawGyroCutoff"));

const YAW_FILTER_KEYS = ["yawGyroCutoff", "yawErrorCutoff", "yawItermRelaxCutoff", "yawItermRelaxLevel"];

/** Restore the yaw filter fields to the firmware defaults (marks the tab dirty until saved). */
function resetYawFilterDefaults() {
    if (!loaded.value || saving.value) {
        return;
    }
    for (const key of YAW_FILTER_KEYS) {
        params[key] = TRANSITION_DEFAULTS[key];
    }
}
const tailRangeInvalid = computed(
    () => supportedKeys.value.has("tailIdle") && supportedKeys.value.has("tailMax") && params.tailIdle > params.tailMax,
);

/** Only settings the connected firmware exposes take part in dirty/save. */
function supportedSnapshot() {
    const out = {};
    for (const key of supportedKeys.value) {
        out[key] = params[key];
    }
    return JSON.stringify(out);
}

function snapshotParams() {
    baseline.value = supportedSnapshot();
}

const dirty = computed(() => loaded.value && baseline.value !== "" && baseline.value !== supportedSnapshot());

async function loadData() {
    loading.value = true;
    loadError.value = "";
    loaded.value = false;
    try {
        const replies = {};
        for (const { name, optional } of TRANSITION_SETTINGS) {
            const lines = await sendCli(`get ${name}`, { timeoutMs: CLI_TIMEOUT_MS });
            if (!mounted) {
                return;
            }
            if (hasCliError(lines)) {
                if (optional) {
                    continue; // unsupported on this firmware: record as missing
                }
                throw new Error(`CLI reported an error reading ${name}`);
            }
            replies[name] = lines;
        }

        const parsed = parseTransitionParams(replies);
        if (!parsed) {
            // The firmware does not expose the VTOL transition settings.
            loadError.value = i18n.getMessage("transitionTuningUnsupported");
            return;
        }

        Object.assign(params, TRANSITION_DEFAULTS, parsed.params);
        supportedKeys.value = parsed.supported;
        loaded.value = true;
        snapshotParams();
    } catch (error) {
        console.error("[TransitionTuning] Failed to load transition settings:", error);
        if (mounted) {
            loadError.value = i18n.getMessage("transitionTuningLoadError");
        }
    } finally {
        if (mounted) {
            loading.value = false;
            GUI.content_ready();
        }
    }
}

async function refresh() {
    if (saving.value) {
        return;
    }
    await loadData();
    if (loaded.value) {
        gui_log(i18n.getMessage("pidTuningDataRefreshed"));
    }
}

async function save() {
    if (!dirty.value || saving.value) {
        return;
    }
    saving.value = true;
    try {
        for (const command of buildTransitionSetCommands(params, supportedKeys.value)) {
            const lines = await sendCli(command, { timeoutMs: CLI_TIMEOUT_MS });
            if (hasCliError(lines)) {
                throw new Error(`CLI reported an error running "${command}"`);
            }
        }
        // `save` writes EEPROM and reboots the FC; hand the reconnect wait to
        // the shared serial-backend cycle like the other CLI-backed tabs.
        await saveAndReconnect();
        if (mounted) {
            gui_log(i18n.getMessage("transitionTuningSaved"));
        }
    } catch (error) {
        console.error("[TransitionTuning] Save failed:", error);
        if (mounted) {
            gui_log(i18n.getMessage("transitionTuningSaveError"));
        }
    } finally {
        saving.value = false;
    }
}

onMounted(() => {
    mounted = true;
    loadData();
});

onUnmounted(() => {
    mounted = false;
    cancelScheduledReconnect();
});
</script>
