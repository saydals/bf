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
                    <SettingRow
                        v-for="row in visibleMc2fwRows"
                        :key="row.key"
                        :label="$t(row.label)"
                        :help="$t(row.help)"
                    >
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
                </UiBox>

                <!-- Airplane -> Tricopter -->
                <UiBox :title="$t('transitionTuningFw2mcSection')" type="neutral">
                    <SettingRow
                        v-for="row in visibleFw2mcRows"
                        :key="row.key"
                        :label="$t(row.label)"
                        :help="$t(row.help)"
                    >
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
                </UiBox>

                <!-- Shared bidirectional transition stabilization -->
                <UiBox
                    v-if="commonTransSupported"
                    :title="$t('transitionTuningCommonSection')"
                    type="neutral"
                    class="xl:col-span-2"
                >
                    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
                        <SettingRow
                            v-if="supportedKeys.has('transForceAngle')"
                            :label="$t('transitionTuningTransForceAngle')"
                            :help="$t('transitionTuningTransForceAngleHelp')"
                        >
                            <USwitch
                                :model-value="params.transForceAngle === 1"
                                :disabled="!loaded"
                                @update:model-value="(val) => (params.transForceAngle = val ? 1 : 0)"
                            />
                        </SettingRow>
                        <SettingRow
                            v-if="supportedKeys.has('transItermCarry')"
                            :label="$t('transitionTuningTransItermCarry')"
                            :help="$t('transitionTuningTransItermCarryHelp')"
                        >
                            <UInputNumber
                                v-model="params.transItermCarry"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits.transItermCarry.min"
                                :max="limits.transItermCarry.max"
                                :step="5"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                    </div>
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

                <!-- Misc (Servo PWM rate + Tricopter Flyaway disarm) -->
                <UiBox :title="$t('transitionTuningServoSection')" type="neutral">
                    <p v-if="!miscSupported" class="text-sm text-dimmed">
                        {{ $t("transitionTuningServoUnsupported") }}
                    </p>
                    <template v-else>
                        <SettingRow
                            v-if="supportedKeys.has('servoPwmRate')"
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
                        <SettingRow
                            v-if="supportedKeys.has('flyawayDisarm')"
                            :label="$t('transitionTuningFlyawayDisarm')"
                            :help="$t('transitionTuningFlyawayDisarmHelp')"
                        >
                            <USwitch
                                :model-value="params.flyawayDisarm === 1"
                                :disabled="!loaded"
                                @update:model-value="(val) => (params.flyawayDisarm = val ? 1 : 0)"
                            />
                        </SettingRow>
                        <SettingRow
                            v-if="supportedKeys.has('accTrimRoll')"
                            :label="$t('transitionTuningAccTrimRoll')"
                            :help="$t('transitionTuningAccTrimRollHelp')"
                        >
                            <UInputNumber
                                v-model="params.accTrimRoll"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits.accTrimRoll.min"
                                :max="limits.accTrimRoll.max"
                                :step="1"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                        <SettingRow
                            v-if="supportedKeys.has('accTrimPitch')"
                            :label="$t('transitionTuningAccTrimPitch')"
                            :help="$t('transitionTuningAccTrimPitchHelp')"
                        >
                            <UInputNumber
                                v-model="params.accTrimPitch"
                                size="xs"
                                orientation="vertical"
                                class="w-24"
                                :min="limits.accTrimPitch.min"
                                :max="limits.accTrimPitch.max"
                                :step="1"
                                :disabled="!loaded"
                            />
                        </SettingRow>
                        <div
                            v-if="supportedKeys.has('accTrimRoll') || supportedKeys.has('accTrimPitch')"
                            class="mt-3 flex justify-end"
                        >
                            <UButton
                                :label="$t('transitionTuningSaveAccTrim')"
                                size="xs"
                                :loading="savingAccTrim"
                                :disabled="!loaded || saving || savingAccTrim"
                                @click="saveLevelTrim"
                            />
                        </div>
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
import { useAccTrimLive } from "@/composables/useAccTrimLive";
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

const {
    savingAccTrim,
    syncBaseline: syncAccTrimBaseline,
    startPolling: startAccTrimPolling,
    stopPolling: stopAccTrimPolling,
    saveAccTrims,
} = useAccTrimLive(({ pitch, roll }) => {
    if (supportedKeys.value.has("accTrimPitch")) {
        params.accTrimPitch = pitch;
    }
    if (supportedKeys.value.has("accTrimRoll")) {
        params.accTrimRoll = roll;
    }
});

const limits = Object.fromEntries(TRANSITION_SETTINGS.map(({ key, min, max }) => [key, { min, max }]));

const mc2fwRows = [
    {
        key: "mc2fwDelay",
        label: "transitionTuningMc2fwDelay",
        help: "transitionTuningMc2fwDelayHelp",
        step: 10,
        required: true,
    },
    {
        key: "mc2fwTilt",
        label: "transitionTuningMc2fwTilt",
        help: "transitionTuningMc2fwTiltHelp",
        step: 10,
        required: true,
    },
    {
        key: "mc2fwMotorDelay",
        label: "transitionTuningMc2fwMotorDelay",
        help: "transitionTuningMc2fwMotorDelayHelp",
        step: 50,
        required: true,
    },
    {
        key: "mc2fwMotorFade",
        label: "transitionTuningMc2fwMotorFade",
        help: "transitionTuningMc2fwMotorFadeHelp",
        step: 50,
    },
    {
        key: "mc2fwRollGain",
        label: "transitionTuningMc2fwRollGain",
        help: "transitionTuningMc2fwRollGainHelp",
        step: 5,
    },
    {
        key: "mc2fwYawMotorGain",
        label: "transitionTuningMc2fwYawMotorGain",
        help: "transitionTuningMc2fwYawMotorGainHelp",
        step: 5,
    },
    {
        key: "mc2fwYawServoGain",
        label: "transitionTuningMc2fwYawServoGain",
        help: "transitionTuningMc2fwYawServoGainHelp",
        step: 5,
    },
    {
        key: "mc2fwPitchGain",
        label: "transitionTuningMc2fwPitchGain",
        help: "transitionTuningMc2fwPitchGainHelp",
        step: 5,
    },
    {
        key: "mc2fwLiftComp",
        label: "transitionTuningMc2fwLiftComp",
        help: "transitionTuningMc2fwLiftCompHelp",
        step: 5,
    },
];

const fw2mcRows = [
    {
        key: "fw2mcDelay",
        label: "transitionTuningFw2mcDelay",
        help: "transitionTuningFw2mcDelayHelp",
        step: 10,
        required: true,
    },
    {
        key: "fw2mcTilt",
        label: "transitionTuningFw2mcTilt",
        help: "transitionTuningFw2mcTiltHelp",
        step: 10,
        required: true,
    },
    {
        key: "fw2mcRollGain",
        label: "transitionTuningFw2mcRollGain",
        help: "transitionTuningFw2mcRollGainHelp",
        step: 5,
    },
    {
        key: "fw2mcYawMotorGain",
        label: "transitionTuningFw2mcYawMotorGain",
        help: "transitionTuningFw2mcYawMotorGainHelp",
        step: 5,
    },
    {
        key: "fw2mcYawServoGain",
        label: "transitionTuningFw2mcYawServoGain",
        help: "transitionTuningFw2mcYawServoGainHelp",
        step: 5,
    },
    {
        key: "fw2mcMinThrottle",
        label: "transitionTuningFw2mcMinThrottle",
        help: "transitionTuningFw2mcMinThrottleHelp",
        step: 10,
    },
];

const tailRows = [
    { key: "tailFf", label: "transitionTuningTailFf", help: "transitionTuningTailFfHelp", step: 1 },
    { key: "tailIdle", label: "transitionTuningTailIdle", help: "transitionTuningTailIdleHelp", step: 1 },
    { key: "tailMax", label: "transitionTuningTailMax", help: "transitionTuningTailMaxHelp", step: 1 },
];

const visibleMc2fwRows = computed(() => mc2fwRows.filter((r) => r.required || supportedKeys.value.has(r.key)));
const visibleFw2mcRows = computed(() => fw2mcRows.filter((r) => r.required || supportedKeys.value.has(r.key)));
const commonTransSupported = computed(
    () => supportedKeys.value.has("transForceAngle") || supportedKeys.value.has("transItermCarry"),
);
const tailSupported = computed(() =>
    TRANSITION_SETTINGS.filter((s) => s.group === "tail").every((s) => supportedKeys.value.has(s.key)),
);
const miscSupported = computed(
    () =>
        supportedKeys.value.has("servoPwmRate") ||
        supportedKeys.value.has("flyawayDisarm") ||
        supportedKeys.value.has("accTrimRoll") ||
        supportedKeys.value.has("accTrimPitch"),
);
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
    stopAccTrimPolling();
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
        if (parsed.supported.has("accTrimRoll") || parsed.supported.has("accTrimPitch")) {
            syncAccTrimBaseline(params.accTrimPitch, params.accTrimRoll);
            startAccTrimPolling();
        }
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

async function saveLevelTrim() {
    if (!loaded.value || saving.value || savingAccTrim.value) {
        return;
    }
    try {
        await saveAccTrims(params.accTrimPitch, params.accTrimRoll);
        if (mounted) {
            snapshotParams();
            gui_log(i18n.getMessage("transitionTuningAccTrimSaved"));
        }
    } catch (error) {
        console.error("[TransitionTuning] Failed to save level trim:", error);
        if (mounted) {
            gui_log(i18n.getMessage("transitionTuningSaveError"));
        }
    }
}

async function save() {
    if (!dirty.value || saving.value) {
        return;
    }
    stopAccTrimPolling();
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
    stopAccTrimPolling();
    cancelScheduledReconnect();
});
</script>
