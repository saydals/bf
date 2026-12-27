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
                            :max="2000"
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
                            :max="3000"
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
                            :max="5000"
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
                            :max="2000"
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
                            :max="3000"
                            :step="10"
                            :disabled="!loaded"
                        />
                    </SettingRow>
                </UiBox>
            </div>

            <div class="content_toolbar toolbar_fixed_bottom flex items-center gap-2">
                <UButton
                    :label="$t('pidTuningButtonRefresh')"
                    :disabled="!dirty || saving"
                    variant="soft"
                    @click="refresh"
                />
                <UButton :label="$t('save')" :disabled="!dirty || saving" @click="save" />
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
const baseline = ref("");
let mounted = true;

function snapshotParams() {
    baseline.value = JSON.stringify({ ...params });
}

const dirty = computed(() => loaded.value && baseline.value !== "" && baseline.value !== JSON.stringify({ ...params }));

async function loadData() {
    loading.value = true;
    loadError.value = "";
    loaded.value = false;
    try {
        const replies = {};
        for (const { name } of TRANSITION_SETTINGS) {
            const lines = await sendCli(`get ${name}`, { timeoutMs: CLI_TIMEOUT_MS });
            if (!mounted) {
                return;
            }
            if (hasCliError(lines)) {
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

        Object.assign(params, parsed);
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
        for (const command of buildTransitionSetCommands(params)) {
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
