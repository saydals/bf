<template>
    <BaseTab tab-name="rescue_tuning">
        <div class="content_wrapper">
            <div class="tab_title">{{ $t("tabRescueTuning") }}</div>

            <div v-if="loadError" class="mb-4 rounded-lg border-2 border-error/50 bg-error/10 p-3 text-sm">
                {{ loadError }}
            </div>
            <div v-else-if="loading" class="mb-4 text-sm text-dimmed">{{ $t("rescueTuningLoading") }}</div>

            <!-- The four-profile autopilot firmware still uses the original Profile 3 workflow. -->
            <UiBox :title="$t('rescueTuningProfileNoticeTitle')" type="warning" class="mb-4">
                <p class="text-sm whitespace-pre-line">{{ $t("rescueTuningProfileNotice") }}</p>
                <p class="text-sm">
                    {{ $t("rescueTuningActiveProfile", { profile: activeProfileLabel }) }}
                    <span v-if="originalProfile !== RESCUE_PROFILE_INDEX" class="text-dimmed">
                        ({{ $t("rescueTuningSwitchedFrom", { profile: originalProfile + 1 }) }})
                    </span>
                </p>
            </UiBox>

            <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 pb-16">
                <!-- GPS Rescue settings (gps_rescue_*) -->
                <UiBox
                    v-for="group in gpsGroups"
                    :key="group.title"
                    :title="$t(group.title)"
                    type="neutral"
                    :class="{ 'xl:col-span-2': group.title === 'y3Return', 'order-last': group.title === 'y3Gps' }"
                >
                    <div class="grid" :class="{ 'md:grid-cols-2 md:gap-x-8': group.title === 'y3Return' }">
                        <div
                            v-for="field in group.fields"
                            :key="field.key"
                            class="flex items-center justify-between gap-3 border-t border-default py-1.5"
                        >
                            <div class="flex items-center gap-1.5 min-w-0">
                                <span class="text-sm font-medium truncate">
                                    {{ $t(field.label) }}
                                    <span v-if="field.unit" class="text-xs font-normal text-muted">
                                        ({{ field.unit }})
                                    </span>
                                </span>
                                <UButton
                                    icon="i-lucide-help-circle"
                                    color="neutral"
                                    variant="ghost"
                                    size="xs"
                                    class="shrink-0 rounded-full"
                                    :aria-label="`${$t(field.label)} ?`"
                                    @click="openHelp(field)"
                                />
                            </div>
                            <div class="w-36 sm:w-40 shrink-0">
                                <USelect
                                    v-if="field.items"
                                    v-model="gpsParams[field.key]"
                                    :aria-label="$t(field.label)"
                                    :items="field.items"
                                    size="xs"
                                    class="w-full"
                                    :disabled="!loaded"
                                />
                                <UInputNumber
                                    v-else
                                    :model-value="gpsParams[field.key] / field.scale"
                                    :aria-label="$t(field.label)"
                                    :min="field.min / field.scale"
                                    :max="field.max / field.scale"
                                    :step="field.step"
                                    :format-options="{ maximumFractionDigits: field.digits }"
                                    size="xs"
                                    orientation="vertical"
                                    class="w-full"
                                    :disabled="!loaded"
                                    @update:model-value="setGpsParam(field, $event)"
                                />
                            </div>
                        </div>
                    </div>
                </UiBox>

                <!-- ROLL / PITCH / YAW axes -->
                <UiBox v-for="section in axisSections" :key="section.title" :title="$t(section.title)" type="neutral">
                    <div
                        v-for="field in section.fields"
                        :key="field.key"
                        class="flex items-center justify-between gap-3 border-t border-default py-1.5"
                    >
                        <div class="flex items-center gap-1.5 min-w-0">
                            <span class="text-sm font-medium truncate">{{ $t(field.label) }}</span>
                            <UButton
                                icon="i-lucide-help-circle"
                                color="neutral"
                                variant="ghost"
                                size="xs"
                                class="shrink-0 rounded-full"
                                :aria-label="`${$t(field.label)} ?`"
                                @click="openHelp(field)"
                            />
                        </div>
                        <div class="w-36 sm:w-40 shrink-0">
                            <UInputNumber
                                v-model="params[field.key]"
                                :aria-label="$t(field.label)"
                                size="xs"
                                orientation="vertical"
                                class="w-full"
                                :min="field.min"
                                :max="field.max"
                                :step="1"
                                :disabled="!loaded"
                                :color="field.pitch && isDescentPitch(params[field.key]) ? 'error' : undefined"
                                :ui="{
                                    base: field.pitch && isDescentPitch(params[field.key]) ? 'bg-error/20' : '',
                                }"
                                :aria-invalid="field.pitch ? isDescentPitch(params[field.key]) : undefined"
                            />
                            <p v-if="field.pitch" class="text-xs text-muted mt-0.5">
                                {{ pitchDegHint(params[field.key]) }}
                                <span v-if="isDescentPitch(params[field.key])" class="text-error">
                                    {{ $t("rescueTuningPitchDescentWarning") }}
                                </span>
                            </p>
                        </div>
                    </div>
                </UiBox>

                <!-- Autopilot (flight plan) stored on FC -->
                <UiBox :title="$t('rescueTuningAutopilotSection')" type="neutral">
                    <p class="text-sm">
                        {{
                            hasAutopilot
                                ? $t("rescueTuningAutopilotStored", { count: autopilotCount })
                                : $t("rescueTuningAutopilotEmpty")
                        }}
                    </p>
                    <div v-if="hasAutopilot" class="flex flex-col gap-1">
                        <div v-for="(wp, idx) in autopilotWaypoints" :key="idx" class="text-xs text-dimmed">
                            #{{ idx + 1 }} — {{ wp.type }} · {{ wp.lat }}, {{ wp.lon }} · {{ wp.alt }}
                        </div>
                    </div>
                    <div class="flex gap-2 mt-2">
                        <UButton
                            :label="$t('rescueTuningAutopilotRefresh')"
                            color="neutral"
                            variant="outline"
                            :disabled="autopilotBusy || !canUseAutopilot"
                            @click="loadAutopilotInfo"
                        />
                        <UButton
                            :label="$t('rescueTuningAutopilotDeleteAll')"
                            color="error"
                            :disabled="autopilotBusy || !canUseAutopilot || !hasAutopilot"
                            @click="showDeleteDialog = true"
                        />
                    </div>
                    <p v-if="!canUseAutopilot" class="text-xs text-dimmed">
                        {{ $t("rescueTuningAutopilotUnsupported") }}
                    </p>
                </UiBox>
            </div>

            <div class="content_toolbar toolbar_fixed_bottom flex items-center gap-2">
                <UButton
                    :label="$t('pidTuningButtonRefresh')"
                    :disabled="loading || saving"
                    variant="soft"
                    @click="refresh"
                />
                <UButton :label="$t('save')" :disabled="!dirty || saving" @click="save" />
            </div>
        </div>

        <UModal v-model:open="helpModalOpen" :title="helpModalTitle" :ui="{ content: 'sm:max-w-2xl' }">
            <template #body>
                <div v-if="activeHelpField" class="flex flex-col gap-4 text-sm leading-relaxed">
                    <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <code v-if="activeHelpField.cli" class="rounded bg-elevated px-2 py-0.5">
                            {{ activeHelpField.cli }}
                        </code>
                        <span class="rounded border border-default px-2 py-0.5">
                            {{ formatFieldRange(activeHelpField) }}
                        </span>
                    </div>
                    <p class="whitespace-pre-line">{{ activeHelpText }}</p>
                </div>
            </template>
            <template #footer>
                <div class="flex w-full justify-end">
                    <UButton :label="$t('close')" color="neutral" variant="soft" @click="helpModalOpen = false" />
                </div>
            </template>
        </UModal>

        <Dialog v-model="showDeleteDialog" :title="$t('rescueTuningAutopilotDeleteTitle')">
            <p>{{ $t("rescueTuningAutopilotDeleteConfirm") }}</p>
            <template #footer>
                <UButton variant="soft" color="neutral" @click="showDeleteDialog = false">
                    {{ $t("cancel") }}
                </UButton>
                <UButton color="error" :disabled="autopilotBusy" @click="deleteAutopilot">
                    {{ $t("rescueTuningAutopilotDeleteAll") }}
                </UButton>
            </template>
        </Dialog>
    </BaseTab>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from "vue";
import BaseTab from "./BaseTab.vue";
import UiBox from "../elements/UiBox.vue";
import Dialog from "../elements/Dialog.vue";
import GUI from "@/js/gui";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import FC from "@/js/fc";
import { mspHelper } from "@/js/msp/MSPHelper";
import { gui_log } from "@/js/gui_log";
import { i18n } from "@/js/localization";
import { send as sendCli, isConnectionClosedError } from "@/composables/useMspCliSession";
import { hasCliError } from "@/js/transitionSettings";
import { parseAutopilotCliValue } from "@/js/autopilotCliValue";
import {
    RESCUE_PROFILE_INDEX,
    RESCUE_DEFAULTS,
    readRescueParams,
    applyRescueParams,
    pidToPitchDeg,
    isDescentPitch,
} from "@/js/rescueMapping";

const FOREGROUND_PROFILE_FALLBACK = 0;

const loading = ref(true);
const loaded = ref(false);
const saving = ref(false);
const loadError = ref("");
const originalProfile = ref(FOREGROUND_PROFILE_FALLBACK);
const params = reactive({ ...RESCUE_DEFAULTS });
const baseline = ref("");

// Standard gps_rescue_* config (single MASTER_VALUE set on this firmware).
// Most fields travel over MSP_GPS_RESCUE(_PIDS); the CLI-only ones are
// read/written over the CLI session below. Values are stored raw (cm/s,
// centi-Hz, tenths of g, ...); field.scale is the display divisor.
const gpsParams = reactive({
    angle: 0,
    returnAltitudeM: 0,
    descentDistanceM: 0,
    groundSpeed: 0,
    throttleMin: 0,
    throttleMax: 0,
    throttleHover: 0,
    sanityChecks: 0,
    minSats: 0,
    ascendRate: 0,
    descendRate: 0,
    allowArmingWithoutFix: 0,
    altitudeMode: 0,
    minStartDistM: 0,
    initialClimbM: 0,
    descentBank: 0,
    bankLimit: 75,
    throttleP: 0,
    throttleI: 0,
    throttleD: 0,
    velP: 0,
    velI: 0,
    velD: 0,
    yawP: 0,
    useMag: null,
    useTakeoffPath: null,
    pitchCutoff: 0,
    disarmThreshold: 0,
});

const CLI_GPS_FIELDS = [
    { key: "useMag", name: "gps_rescue_use_mag", toggle: true },
    { key: "useTakeoffPath", name: "gps_rescue_use_takeoff_path", toggle: true },
    { key: "pitchCutoff", name: "gps_rescue_pitch_cutoff" },
    { key: "disarmThreshold", name: "gps_rescue_disarm_threshold" },
];

// Preserve unused legacy fields in the fixed MSP payload, but never expose
// them as tuning controls. Autopilot gps_rescue.c uses fixed VELOCITY_KP/KI
// for throttle speed control and Profile 3 for altitude/pitch control.
const MSP_GPS_KEYS = [
    "angle",
    "returnAltitudeM",
    "descentDistanceM",
    "groundSpeed",
    "throttleMin",
    "throttleMax",
    "throttleHover",
    "sanityChecks",
    "minSats",
    "ascendRate",
    "descendRate",
    "allowArmingWithoutFix",
    "altitudeMode",
    "minStartDistM",
    "initialClimbM",
    "descentBank",
    "bankLimit",
    "throttleP",
    "throttleI",
    "throttleD",
    "velP",
    "velI",
    "velD",
    "yawP",
];

const t = (key) => i18n.getMessage(key);
const toggleItems = [
    { label: "OFF", value: 0 },
    { label: "ON", value: 1 },
];
const num = (key, label, cli, help, min, max, unit = "", scale = 1) => ({
    key,
    label,
    cli,
    help,
    min,
    max,
    unit,
    scale,
    step: scale >= 10 ? 0.1 : 1,
    digits: scale >= 100 ? 2 : scale === 10 ? 1 : 0,
});
const gpsGroups = computed(() => [
    {
        title: "y3Gps",
        fields: [
            num("minSats", "y3_min_sats", "gps_rescue_min_sats", "y3_min_satsHelp", 5, 50),
            {
                key: "allowArmingWithoutFix",
                label: "y3_allow_arming_without_fix",
                cli: "gps_rescue_allow_arming_without_fix",
                help: "y3_allow_arming_without_fix_fw",
                items: toggleItems,
            },
            ...(gpsParams.useMag != null
                ? [
                    {
                        key: "useMag",
                        label: "y3_use_mag",
                        cli: "gps_rescue_use_mag",
                        help: "y3_use_magHelp",
                        items: toggleItems,
                    },
                ]
                : []),
        ],
    },
    {
        title: "y3Return",
        fields: [
            {
                key: "altitudeMode",
                label: "y3_alt_mode",
                cli: "gps_rescue_alt_mode",
                help: "y3_alt_modeHelp",
                items: [
                    { label: t("failsafeGpsRescueItemAltitudeModeMaxAlt"), value: 0 },
                    { label: t("failsafeGpsRescueItemAltitudeModeFixedAlt"), value: 1 },
                    { label: t("failsafeGpsRescueItemAltitudeModeCurrentAlt"), value: 2 },
                ],
            },
            num("initialClimbM", "y3_initial_climb", "gps_rescue_initial_climb", "y3_initial_climb_fw", 0, 100, "m"),
            num("returnAltitudeM", "y3_return_alt", "gps_rescue_return_alt", "y3_return_altHelp", 5, 1000, "m"),
            num("groundSpeed", "y3_ground_speed", "gps_rescue_ground_speed", "y3_ground_speed_fw", 0, 3000, "m/s", 100),
            num("descentDistanceM", "y3_descent_dist", "gps_rescue_descent_dist", "y3_descent_dist_fw", 10, 500, "m"),
            num("angle", "y3_max_angle", "gps_rescue_max_angle", "y3_max_angle_fw", 30, 60, "°"),
            num("bankLimit", "y3_bank_limit", "gps_rescue_bank_limit", "y3_bank_limitHelp", 30, 90, "°"),
            num("descentBank", "y3_descent_bank", "gps_rescue_descent_bank", "y3_descent_bankHelp", 15, 45, "°"),
            {
                key: "useTakeoffPath",
                label: "rescueTuningUseTakeoffPath",
                cli: "gps_rescue_use_takeoff_path",
                help: "rescueTuningUseTakeoffPathHelp",
                items: toggleItems,
            },
        ].filter((field) => field.key !== "useTakeoffPath" || gpsParams.useTakeoffPath != null),
    },
    {
        title: "y3Control",
        fields: [
            num("throttleMin", "y3_throttle_min", "gps_rescue_throttle_min", "y3_throttle_min_fw", 1000, 2000, "µs"),
            num(
                "throttleHover",
                "y3_throttle_hover",
                "gps_rescue_throttle_hover",
                "y3_throttle_hover_fw",
                1000,
                2000,
                "µs",
            ),
            num("throttleMax", "y3_throttle_max", "gps_rescue_throttle_max", "y3_throttle_max_fw", 1000, 2000, "µs"),
            num("yawP", "y3_yaw_p", "gps_rescue_yaw_p", "y3_yaw_p_fw", 0, 255),
            num("pitchCutoff", "y3_pitch_cutoff", "gps_rescue_pitch_cutoff", "y3_pitch_cutoff_fw", 10, 255, "Hz", 100),
            num(
                "disarmThreshold",
                "y3_disarm_threshold",
                "gps_rescue_disarm_threshold",
                "y3_disarm_thresholdHelp",
                1,
                250,
                "g",
                10,
            ),
        ],
    },
]);

const axisSections = [
    {
        title: "rescueTuningRollSection",
        fields: [
            {
                key: "bankGain",
                label: "rescueTuningBankGain",
                cli: "p_roll",
                help: "rescueTuningBankGainHelp",
                min: 0,
                max: 250,
            },
            {
                key: "bankPitchGain",
                label: "rescueTuningBankPitchGain",
                cli: "i_roll",
                help: "rescueTuningBankPitchGainHelp",
                min: 0,
                max: 250,
            },
            {
                key: "bankYawGain",
                label: "rescueTuningBankYawGain",
                cli: "d_roll",
                help: "rescueTuningBankYawGainHelp",
                min: 0,
                max: 250,
            },
            {
                key: "shuttleCount",
                label: "rescueTuningShuttleCount",
                cli: "d_min_roll",
                help: "rescueTuningShuttleCountHelp",
                min: 0,
                max: 255,
            },
            {
                key: "shuttleDistance",
                label: "rescueTuningShuttleDistance",
                cli: "f_roll",
                help: "rescueTuningShuttleDistanceHelp",
                min: 0,
                max: 65535,
            },
        ],
    },
    {
        title: "rescueTuningPitchSection",
        fields: [
            {
                key: "ascendPitch",
                label: "rescueTuningAscendPitch",
                cli: "p_pitch",
                help: "rescueTuningAscendPitchHelp",
                min: 0,
                max: 250,
                pitch: true,
            },
            {
                key: "midPitch",
                label: "rescueTuningMidPitch",
                cli: "i_pitch",
                help: "rescueTuningMidPitchHelp",
                min: 0,
                max: 250,
                pitch: true,
            },
            {
                key: "landingPitch",
                label: "rescueTuningLandingPitch",
                cli: "d_pitch",
                help: "rescueTuningLandingPitchHelp",
                min: 0,
                max: 250,
                pitch: true,
            },
            {
                key: "altHoldGain",
                label: "rescueTuningAltHoldGain",
                cli: "f_pitch",
                help: "rescueTuningAltHoldGainHelp",
                min: 0,
                max: 250,
            },
            {
                key: "landingSpeed",
                label: "rescueTuningLandingSpeed",
                cli: "d_min_pitch",
                help: "rescueTuningLandingSpeedHelp",
                min: 0,
                max: 255,
            },
        ],
    },
    {
        title: "rescueTuningYawSection",
        fields: [
            {
                key: "sbankGain",
                label: "rescueTuningSbankGain",
                cli: "p_yaw",
                help: "rescueTuningSbankGainHelp",
                min: 0,
                max: 250,
            },
            {
                key: "sbankPitchGain",
                label: "rescueTuningSbankPitchGain",
                cli: "i_yaw",
                help: "rescueTuningSbankPitchGainHelp",
                min: 0,
                max: 250,
            },
            {
                key: "descentAlt",
                label: "rescueTuningDescentAlt",
                cli: "d_yaw",
                help: "rescueTuningDescentAltHelp",
                min: 0,
                max: 250,
            },
            {
                key: "landingAlt",
                label: "rescueTuningLandingAlt",
                cli: "d_min_yaw",
                help: "rescueTuningLandingAltHelp",
                min: 0,
                max: 255,
            },
            {
                key: "headingYawGain",
                label: "rescueTuningHeadingYawGain",
                cli: "f_yaw",
                help: "rescueTuningHeadingYawGainHelp",
                min: 0,
                max: 250,
            },
        ],
    },
];

const activeHelpField = ref(null);
const helpModalOpen = computed({
    get: () => activeHelpField.value !== null,
    set: (open) => {
        if (!open) {
            activeHelpField.value = null;
        }
    },
});
const helpModalTitle = computed(() => {
    if (!activeHelpField.value) {
        return "";
    }
    const label = t(activeHelpField.value.label);
    return activeHelpField.value.unit ? `${label} (${activeHelpField.value.unit})` : label;
});
const activeHelpText = computed(() => (activeHelpField.value?.help ? t(activeHelpField.value.help) : ""));

function openHelp(field) {
    activeHelpField.value = field;
}

function formatFieldRange(field) {
    if (field.items) {
        return field.items.map((item) => item.label).join(" / ");
    }
    const scale = field.scale ?? 1;
    const unit = field.unit ? ` ${field.unit}` : "";
    return `${field.min / scale} – ${field.max / scale}${unit}`;
}

function setGpsParam(field, value) {
    gpsParams[field.key] = value == null ? NaN : Math.round(value * field.scale);
}

function parseCliGpsValue(lines, name) {
    return parseAutopilotCliValue(lines ?? [], name);
}

async function loadGpsParams() {
    await MSP.promise(MSPCodes.MSP_GPS_RESCUE);
    await MSP.promise(MSPCodes.MSP_GPS_RESCUE_PIDS);
    for (const key of MSP_GPS_KEYS) {
        gpsParams[key] = FC.GPS_RESCUE[key] ?? 0;
    }
    for (const { key, name, toggle } of CLI_GPS_FIELDS) {
        const lines = await sendCli(`get ${name}`, { timeoutMs: 5000 });
        const value = parseCliGpsValue(lines, name);
        // Older firmware lacks the route switch; non-MAG builds lack the compass.
        if (toggle && (hasCliError(lines) || (value !== 0 && value !== 1))) {
            gpsParams[key] = null;
            continue;
        }
        if (hasCliError(lines)) {
            throw new Error(`CLI reported an error reading ${name}`);
        }
        if (value === null) {
            throw new Error(`CLI did not report ${name}`);
        }
        gpsParams[key] = value;
    }
}

const autopilotBusy = ref(false);
const autopilotWaypoints = ref([]);
const showDeleteDialog = ref(false);

async function selectProfile(index) {
    FC.CONFIG.profile = index;
    await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [index]);
}

async function loadProfile3Params() {
    await selectProfile(RESCUE_PROFILE_INDEX);
    await MSP.promise(MSPCodes.MSP_PID);
    await MSP.promise(MSPCodes.MSP_PID_ADVANCED);
    Object.assign(params, readRescueParams(FC.PIDS, FC.ADVANCED_TUNING));
}

function snapshotParams() {
    baseline.value = JSON.stringify({ params: { ...params }, gps: { ...gpsParams } });
}

const dirty = computed(
    () =>
        loaded.value &&
        baseline.value !== "" &&
        baseline.value !== JSON.stringify({ params: { ...params }, gps: { ...gpsParams } }),
);

const activeProfileLabel = computed(() => (FC.CONFIG.profile ?? RESCUE_PROFILE_INDEX) + 1);

const canUseAutopilot = computed(() => FC.CONFIG?.buildOptions?.includes("USE_FLIGHT_PLAN") ?? false);
const hasAutopilot = computed(() => autopilotWaypoints.value.length > 0);
const autopilotCount = computed(() => autopilotWaypoints.value.length);

function pitchDegHint(pid) {
    return `→ ${pidToPitchDeg(pid)}°`;
}

async function loadAutopilotInfo() {
    if (!canUseAutopilot.value) {
        autopilotWaypoints.value = [];
        return;
    }
    autopilotBusy.value = true;
    try {
        const lines = await sendCli("waypoint list", { timeoutMs: 5000 });
        const waypoints = [];
        for (const line of lines ?? []) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("waypoint insert ")) {
                continue;
            }
            const parts = trimmed.split(/\s+/);
            if (parts.length < 10) {
                continue;
            }
            waypoints.push({
                lat: parts[3],
                lon: parts[4],
                alt: `${parts[5]} cm`,
                type: parts[7],
            });
        }
        autopilotWaypoints.value = waypoints;
    } catch (error) {
        if (!isConnectionClosedError(error)) {
            console.error("[RescueTuning] Failed to list waypoints:", error);
            gui_log(i18n.getMessage("rescueTuningAutopilotLoadError") || "Failed to load autopilot waypoints from FC");
        }
        autopilotWaypoints.value = [];
    } finally {
        autopilotBusy.value = false;
    }
}

async function deleteAutopilot() {
    autopilotBusy.value = true;
    try {
        await sendCli("waypoint clear", { timeoutMs: 5000 });
        await sendCli("save", { timeoutMs: 5000 });
        autopilotWaypoints.value = [];
        gui_log(i18n.getMessage("rescueTuningAutopilotDeleted") || "Autopilot waypoints cleared on FC");
    } catch (error) {
        if (!isConnectionClosedError(error)) {
            console.error("[RescueTuning] Failed to clear waypoints:", error);
            gui_log(i18n.getMessage("rescueTuningAutopilotLoadError") || "Failed to clear autopilot waypoints");
        } else {
            autopilotWaypoints.value = [];
        }
    } finally {
        autopilotBusy.value = false;
        showDeleteDialog.value = false;
    }
}

async function loadData() {
    loading.value = true;
    loadError.value = "";
    try {
        originalProfile.value = FC.CONFIG.profile ?? FOREGROUND_PROFILE_FALLBACK;
        await loadProfile3Params();
        try {
            await loadGpsParams();
        } catch (error) {
            loadError.value = i18n.getMessage("y3LoadError");
            throw error;
        }
        loaded.value = true;
        snapshotParams();
        await loadAutopilotInfo();
    } catch (error) {
        console.error("[RescueTuning] Failed to load Profile 3:", error);
        loadError.value ||= i18n.getMessage("rescueTuningLoadError") || "Failed to load PID Profile 3 from FC";
        loaded.value = false;
    } finally {
        loading.value = false;
        GUI.content_ready();
    }
}

async function refresh() {
    if (saving.value || loading.value) {
        return;
    }
    loading.value = true;
    loaded.value = false;
    loadError.value = "";
    try {
        await loadProfile3Params();
        try {
            await loadGpsParams();
        } catch (error) {
            loadError.value = i18n.getMessage("y3LoadError");
            throw error;
        }
        snapshotParams();
        loaded.value = true;
        gui_log(i18n.getMessage("pidTuningDataRefreshed"));
    } catch (error) {
        loadError.value ||= i18n.getMessage("rescueTuningLoadError");
        console.error("[RescueTuning] Refresh failed:", error);
    } finally {
        loading.value = false;
    }
}

async function restoreOriginalProfile() {
    try {
        if ((FC.CONFIG.profile ?? FOREGROUND_PROFILE_FALLBACK) !== originalProfile.value) {
            await selectProfile(originalProfile.value);
        }
    } catch (error) {
        console.error("[RescueTuning] Failed to restore original profile:", error);
    }
}

async function save() {
    if (!dirty.value || saving.value) {
        return;
    }
    saving.value = true;
    try {
        applyRescueParams(FC.PIDS, FC.ADVANCED_TUNING, params);
        for (const key of MSP_GPS_KEYS) {
            FC.GPS_RESCUE[key] = Math.round(gpsParams[key]);
        }
        await MSP.promise(MSPCodes.MSP_SET_PID, mspHelper.crunch(MSPCodes.MSP_SET_PID));
        await MSP.promise(MSPCodes.MSP_SET_PID_ADVANCED, mspHelper.crunch(MSPCodes.MSP_SET_PID_ADVANCED));
        await MSP.promise(MSPCodes.MSP_SET_GPS_RESCUE, mspHelper.crunch(MSPCodes.MSP_SET_GPS_RESCUE));
        await MSP.promise(MSPCodes.MSP_SET_GPS_RESCUE_PIDS, mspHelper.crunch(MSPCodes.MSP_SET_GPS_RESCUE_PIDS));
        for (const { key, name, toggle } of CLI_GPS_FIELDS) {
            if (toggle && gpsParams[key] == null) continue;
            const value = toggle ? (gpsParams[key] ? "ON" : "OFF") : Math.round(gpsParams[key]);
            const lines = await sendCli(`set ${name} = ${value}`, { timeoutMs: 5000 });
            if (hasCliError(lines)) {
                throw new Error(`CLI reported an error setting ${name}`);
            }
        }
        await MSP.promise(MSPCodes.MSP_EEPROM_WRITE);
        snapshotParams();
        gui_log(i18n.getMessage("rescueTuningSaved"));
    } catch (error) {
        console.error("[RescueTuning] Save failed:", error);
        gui_log(i18n.getMessage("rescueTuningSaveError") || "Failed to save rescue tuning");
    } finally {
        saving.value = false;
    }
}

onMounted(() => {
    loadData();
});

onUnmounted(() => {
    restoreOriginalProfile();
});
</script>
