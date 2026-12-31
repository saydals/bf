<template>
    <BaseTab tab-name="servos">
        <div class="content_wrapper">
            <div class="tab_title" v-html="$t('tabServos')"></div>
            <div class="cf_doc_version_bt">
                <WikiButton docUrl="servos" />
            </div>

            <div v-if="isSupported" class="flex flex-col gap-4">
                <UiBox :title="$t('servosChangeDirection')">
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-muted">
                        <span>
                            최대 8개 서보 (GUI Servo 1 = CLI 0). <code>smix</code> 규칙은 MSP(241/242)로 재부팅 없이
                            읽고 저장됩니다.
                        </span>
                        <div class="flex items-center gap-2">
                            <span v-if="cliMixerState.resourcesLoaded" class="text-emerald-500"> 핀 정보 로드됨 </span>
                            <UButton
                                size="xs"
                                variant="soft"
                                icon="i-lucide-cpu"
                                label="CLI 핀 정보 읽기"
                                :loading="cliMixerState.loading"
                                :disabled="cliMixerState.saving"
                                @click="onReadResources"
                            />
                        </div>
                    </div>

                    <div v-if="cliMixerState.error" class="text-xs text-red-500 mb-2">
                        CLI 핀 정보 오류: {{ cliMixerState.error }}
                    </div>

                    <div class="flex flex-col gap-2">
                        <div
                            v-for="(servo, index) in servoConfigs"
                            :key="index"
                            class="rounded-md border border-(--ui-border) p-2.5 transition-opacity"
                            :class="isServoDisabled(index) ? 'opacity-45 bg-(--ui-bg-muted)/40' : 'bg-(--ui-bg)'"
                        >
                            <!-- Main Servo Config Row -->
                            <div class="flex flex-wrap items-end gap-2">
                                <div class="w-28 shrink-0">
                                    <div class="text-sm font-semibold">
                                        Servo {{ index + 1 }}
                                        <span class="text-[10px] font-normal text-muted">(CLI {{ index }})</span>
                                    </div>
                                    <div class="text-[10px] text-muted">
                                        <span v-if="servoState(index) === 'none'"
                                            >하드웨어 없음 ({{ servoPinLabel(index) }})</span
                                        >
                                        <span v-else-if="servoState(index) === 'addable'"
                                            >미사용 · 핀: {{ servoPinLabel(index) }}</span
                                        >
                                        <span v-else-if="cliMixerState.resourcesLoaded"
                                            >핀: {{ servoPinLabel(index) }}</span
                                        >
                                        <span v-else>규칙 {{ getRulesForServo(index).length }}개</span>
                                    </div>
                                </div>

                                <div class="w-20">
                                    <div class="text-[10px] font-bold text-muted mb-0.5">{{ $t("servosMin") }}</div>
                                    <UInputNumber
                                        v-model="servo.min"
                                        :min="500"
                                        :max="2500"
                                        :step="1"
                                        size="xs"
                                        orientation="vertical"
                                        :disabled="isServoDisabled(index)"
                                        :format-options="{ useGrouping: false }"
                                        class="w-full"
                                        @change="onServoChange"
                                    />
                                </div>

                                <div class="w-20">
                                    <div class="text-[10px] font-bold text-muted mb-0.5">{{ $t("servosMid") }}</div>
                                    <UInputNumber
                                        v-model="servo.middle"
                                        :min="500"
                                        :max="2500"
                                        :step="1"
                                        size="xs"
                                        orientation="vertical"
                                        :disabled="isServoDisabled(index)"
                                        :format-options="{ useGrouping: false }"
                                        class="w-full"
                                        @change="onServoChange"
                                    />
                                </div>

                                <div class="w-20">
                                    <div class="text-[10px] font-bold text-muted mb-0.5">{{ $t("servosMax") }}</div>
                                    <UInputNumber
                                        v-model="servo.max"
                                        :min="500"
                                        :max="2500"
                                        :step="1"
                                        size="xs"
                                        orientation="vertical"
                                        :disabled="isServoDisabled(index)"
                                        :format-options="{ useGrouping: false }"
                                        class="w-full"
                                        @change="onServoChange"
                                    />
                                </div>

                                <div class="w-32">
                                    <div class="text-[10px] font-bold text-muted mb-0.5">&lt; 믹싱채널 &gt;</div>
                                    <USelect
                                        v-model="servo.indexOfChannelToForward"
                                        :items="forwardChannelOptions"
                                        size="xs"
                                        :disabled="isServoDisabled(index)"
                                        class="w-full"
                                        @change="onServoChange"
                                    />
                                </div>

                                <div class="w-32">
                                    <div class="text-[10px] font-bold text-muted mb-0.5">
                                        {{ $t("servosRateAndDirection") }}
                                    </div>
                                    <USelect
                                        v-model="servo.rate"
                                        :items="rateOptions"
                                        size="xs"
                                        :disabled="isServoDisabled(index)"
                                        class="w-full"
                                        @change="onServoChange"
                                    />
                                </div>

                                <div class="shrink-0">
                                    <div class="text-[10px] font-bold text-muted mb-0.5">
                                        {{ $t("servosFixedTest") }}
                                    </div>
                                    <div class="flex gap-1">
                                        <UButton
                                            v-for="position in SERVO_FIXED_POSITIONS"
                                            :key="position.key"
                                            size="xs"
                                            :label="$t(position.labelKey)"
                                            :color="fixedServoTests[index] === position.key ? 'primary' : 'neutral'"
                                            :variant="fixedServoTests[index] === position.key ? 'solid' : 'soft'"
                                            :disabled="isServoDisabled(index)"
                                            @click="toggleFixedServoTest(index, position.key)"
                                        />
                                    </div>
                                </div>

                                <div class="ml-auto">
                                    <UButton
                                        v-if="servoState(index) === 'addable'"
                                        size="xs"
                                        variant="soft"
                                        color="primary"
                                        icon="i-lucide-plus"
                                        label="서보 추가"
                                        @click="activateServo(index)"
                                    />
                                    <UButton
                                        v-else-if="servoState(index) === 'used'"
                                        size="xs"
                                        variant="soft"
                                        icon="i-lucide-plus"
                                        label="규칙 추가"
                                        :disabled="totalRuleCount >= MAX_SERVO_RULES"
                                        @click="addRule(index)"
                                    />
                                </div>
                            </div>

                            <!-- Per-servo smix rules -->
                            <div
                                v-if="getRulesForServo(index).length > 0"
                                class="mt-2 pt-2 border-t border-(--ui-border)/60 flex flex-col gap-1.5 pl-4"
                            >
                                <div
                                    v-for="rule in getRulesForServo(index)"
                                    :key="rule._uid"
                                    class="flex flex-wrap items-center gap-2 text-xs"
                                >
                                    <span class="text-[10px] text-muted w-10">smix</span>
                                    <USelect
                                        v-model="rule.inputSource"
                                        :items="inputSourceOptions"
                                        size="xs"
                                        :disabled="isServoDisabled(index)"
                                        class="w-40"
                                    />
                                    <div class="flex items-center gap-1">
                                        <span class="text-[10px] text-muted">Rate</span>
                                        <UInputNumber
                                            v-model="rule.rate"
                                            :min="-125"
                                            :max="125"
                                            :step="5"
                                            size="xs"
                                            :disabled="isServoDisabled(index)"
                                            :format-options="{ useGrouping: false }"
                                            class="w-24"
                                        />
                                        <span class="text-[10px] text-muted">%</span>
                                    </div>
                                    <div class="flex items-center gap-1">
                                        <span class="text-[10px] text-muted">Min</span>
                                        <UInputNumber
                                            v-model="rule.min"
                                            :min="0"
                                            :max="100"
                                            :step="1"
                                            size="xs"
                                            :disabled="isServoDisabled(index)"
                                            :format-options="{ useGrouping: false }"
                                            class="w-28"
                                        />
                                    </div>
                                    <div class="flex items-center gap-1">
                                        <span class="text-[10px] text-muted">Max</span>
                                        <UInputNumber
                                            v-model="rule.max"
                                            :min="0"
                                            :max="100"
                                            :step="1"
                                            size="xs"
                                            :disabled="isServoDisabled(index)"
                                            :format-options="{ useGrouping: false }"
                                            class="w-28"
                                        />
                                    </div>
                                    <div class="flex items-center gap-1">
                                        <span class="text-[10px] text-muted">Speed</span>
                                        <UInputNumber
                                            v-model="rule.speed"
                                            :min="0"
                                            :max="255"
                                            :step="1"
                                            size="xs"
                                            :disabled="isServoDisabled(index)"
                                            :format-options="{ useGrouping: false }"
                                            class="w-28"
                                        />
                                    </div>
                                    <UButton
                                        size="xs"
                                        variant="ghost"
                                        color="error"
                                        icon="i-lucide-trash-2"
                                        :disabled="isServoDisabled(index)"
                                        @click="removeRule(rule._uid)"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="flex items-center justify-between gap-2 mt-3">
                        <div class="flex items-center gap-2">
                            <USwitch v-model="liveMode" size="sm" />
                            <span class="text-sm">{{ $t("servosLiveMode") }}</span>
                        </div>
                        <span class="text-xs text-muted">
                            전체 <code>smix</code> 규칙: {{ totalRuleCount }} / {{ MAX_SERVO_RULES }}
                            <span v-if="usingBuiltinServoRules" class="ml-1 text-sky-500"
                                >(기본값 내장 — 수정 후 저장 시 커스텀 적용)</span
                            >
                        </span>
                    </div>
                </UiBox>

                <!-- Servo visualization bars -->
                <UiBox :title="$t('servosText')" class="mt-2">
                    <ul class="grid grid-cols-8 gap-2 mb-1">
                        <li
                            v-for="i in 8"
                            :key="'title' + i"
                            class="text-center text-xs font-bold"
                            :class="isServoDisabled(i - 1) ? 'opacity-40' : ''"
                            :title="$t(`servoNumber${i}`)"
                        >
                            {{ i }}
                        </li>
                    </ul>
                    <ul class="grid grid-cols-8 gap-2">
                        <li
                            v-for="i in 8"
                            :key="'bar' + i"
                            class="relative h-[100px]"
                            :class="isServoDisabled(i - 1) ? 'opacity-40' : ''"
                            :style="{ '--bar-opacity': getBarOpacity(servoData[i - 1] ?? 1500) }"
                        >
                            <div class="absolute inset-x-0 bottom-[45px] z-10 text-center text-[10px] font-bold">
                                {{ servoData[i - 1] ?? 1500 }}
                            </div>
                            <UProgress
                                orientation="vertical"
                                inverted
                                :model-value="getBarHeight(servoData[i - 1] ?? 1500)"
                                :max="100"
                                color="warning"
                                size="2xl"
                                :ui="{
                                    root: '!w-full',
                                    base: '!w-full !rounded-md border border-(--ui-border)',
                                    indicator: '!rounded-none !transition-none opacity-(--bar-opacity)',
                                }"
                                class="h-full"
                            />
                        </li>
                    </ul>
                </UiBox>
            </div>
        </div>

        <!-- Save button toolbar -->
        <div v-if="isSupported" class="content_toolbar toolbar_fixed_bottom">
            <div class="flex gap-2">
                <UButton :label="$t('servosButtonSave')" :disabled="!configHasChanged" @click="saveServoConfig" />
            </div>
        </div>
    </BaseTab>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from "vue";
import BaseTab from "./BaseTab.vue";
import WikiButton from "@/components/elements/WikiButton.vue";
import UiBox from "@/components/elements/UiBox.vue";
import { useTranslation } from "i18next-vue";
import GUI from "@/js/gui";
import FC from "@/js/fc";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import { mspHelper } from "@/js/msp/MSPHelper";
import { gui_log } from "@/js/gui_log";
import { i18n } from "@/js/localization";
import { useInterval } from "@/composables/useInterval";
import { useTimeout } from "@/composables/useTimeout";
import { SERVO_FIXED_POSITIONS, applyFixedServoTestToggle, resolveServoLiveConfig } from "@/js/servoFixedTest";
import { useCliPassthrough, getBuiltinServoMixerRules } from "@/composables/useCliPassthrough";
import { useProfileChangePolling } from "@/composables/useProfileChangePolling";

const MAX_SUPPORTED_SERVOS = 8;
const MAX_SERVO_RULES = 16;

// Matches autopilot / y3vtol inputSource_e in src/main/flight/servos.h
const INPUT_SOURCES = [
    { value: 0, label: "Stab Roll" },
    { value: 1, label: "Stab Pitch" },
    { value: 2, label: "Stab Yaw" },
    { value: 3, label: "Stab Throttle" },
    { value: 4, label: "RC Roll" },
    { value: 5, label: "RC Pitch" },
    { value: 6, label: "RC Yaw" },
    { value: 7, label: "RC Throttle" },
    { value: 8, label: "RC AUX1" },
    { value: 9, label: "RC AUX2" },
    { value: 10, label: "RC AUX3" },
    { value: 11, label: "RC AUX4" },
    { value: 12, label: "Gimbal Pitch" },
    { value: 13, label: "Gimbal Roll" },
    { value: 14, label: "Bird Flap" },
];

const { t } = useTranslation();
const { addInterval } = useInterval();
const { addTimeout } = useTimeout();
const { cliMixerState, readMixerAndResources, isServoResourceAvailable } = useCliPassthrough();

const isSupported = ref(false);
const liveMode = ref(false);
const servoConfigs = reactive([]);
// Per-servo fixed-output test: null, or "min" | "middle" | "max" while pinned.
const fixedServoTests = reactive(Array.from({ length: MAX_SUPPORTED_SERVOS }, () => null));
const anyServoFixed = computed(() => fixedServoTests.some(Boolean));
const servoRules = reactive([]);
const servoData = reactive([]);
const originalConfigs = ref("");
const originalRules = ref("");
const usingBuiltinServoRules = ref(false);
let nextRuleUid = 1;

const totalChannels = computed(() => FC.RC?.active_channels || 8);
const totalRuleCount = computed(() => servoRules.length);

const inputSourceOptions = computed(() => INPUT_SOURCES);

// Compact single dropdown for channel forwarding (< 믹싱채널 >)
const forwardChannelOptions = computed(() => {
    const opts = [{ value: 255, label: "없음 (None)" }];
    for (let ch = 1; ch <= totalChannels.value; ch++) {
        const label = ch <= 4 ? `CH${ch}` : `AUX${ch - 4} (CH${ch})`;
        opts.push({ value: ch - 1, label });
    }
    return opts;
});

// Rate options: 100% down to -100%, as {value, label} for USelect
const rateOptions = computed(() => {
    const opts = [];
    for (let i = 100; i > -101; i--) {
        opts.push({ value: i, label: `${t("servosRate")} ${i}%` });
    }
    return opts;
});

function serializeRules(rules) {
    return JSON.stringify(
        rules.map(({ targetChannel, inputSource, rate, speed, min, max, box }) => ({
            targetChannel,
            inputSource,
            rate,
            speed,
            min,
            max,
            box,
        })),
    );
}

const configHasChanged = computed(
    () => originalConfigs.value !== JSON.stringify(servoConfigs) || originalRules.value !== serializeRules(servoRules),
);

// Servos the user explicitly enabled via "서보 추가" (no smix rule yet).
const activatedServos = reactive(new Set());

/**
 * "used": has smix rules (or user activated it) / "addable": pin assigned but no rules / "none": no hardware.
 */
function servoState(index0Based) {
    if (getRulesForServo(index0Based).length > 0) {
        return "used";
    }
    if (!isServoResourceAvailable(index0Based + 1)) {
        return "none";
    }
    return activatedServos.has(index0Based) ? "used" : "addable";
}

function isServoDisabled(index0Based) {
    return servoState(index0Based) !== "used";
}

function activateServo(index0Based) {
    if (servoState(index0Based) === "addable") {
        activatedServos.add(index0Based);
    }
}

function servoPinLabel(index0Based) {
    if (!cliMixerState.resourcesLoaded) {
        return "-";
    }
    return cliMixerState.servoResources[index0Based + 1] ?? "NONE";
}

function getRulesForServo(servoIndex) {
    return servoRules.filter((r) => r.targetChannel === servoIndex);
}

function addRule(servoIndex) {
    if (servoRules.length >= MAX_SERVO_RULES) {
        return;
    }
    servoRules.push({
        _uid: nextRuleUid++,
        targetChannel: servoIndex,
        inputSource: 0,
        rate: 100,
        speed: 0,
        min: 0,
        max: 100,
        box: 0,
    });
}

function removeRule(uid) {
    const idx = servoRules.findIndex((r) => r._uid === uid);
    if (idx !== -1) {
        servoRules.splice(idx, 1);
    }
}

// Bar height as percentage (0-100) for UProgress
function getBarHeight(value) {
    const clamped = Math.min(Math.max(value - 1000, 0), 1000);
    return (clamped / 1000) * 100;
}

// Bar opacity string for CSS variable
function getBarOpacity(value) {
    const alpha = Math.min(Math.max((value - 1000) / 1000, 0), 1);
    return alpha.toFixed(2);
}

function sendLiveServoConfigurations() {
    addTimeout("servos_update", () => updateServos(false), 10);
}

/**
 * Toggle a servo's fixed-output test position and apply it live:
 * pressing the active button releases it, pressing another replaces it.
 */
function toggleFixedServoTest(index, position) {
    const next = applyFixedServoTestToggle(fixedServoTests, index, position);
    next.forEach((value, i) => {
        fixedServoTests[i] = value;
    });
    sendLiveServoConfigurations();
}

function onServoChange() {
    if (liveMode.value || anyServoFixed.value) {
        sendLiveServoConfigurations();
    }
}

function updateServos(saveToEeprom) {
    const SERVO_MIN = 500;
    const SERVO_MAX = 2500;

    // A save must never persist a fixed test (min = middle = max): release
    // every test first so the written values are the real servo settings.
    if (saveToEeprom) {
        fixedServoTests.fill(null);
    }

    for (let i = 0; i < servoConfigs.length; i++) {
        const src = servoConfigs[i];
        const cfg = FC.SERVO_CONFIG[i];

        const min = Math.min(Math.max(src.min ?? SERVO_MIN, SERVO_MIN), SERVO_MAX);
        const middle = Math.min(Math.max(src.middle ?? SERVO_MIN, SERVO_MIN), SERVO_MAX);
        const max = Math.min(Math.max(src.max ?? SERVO_MAX, SERVO_MIN), SERVO_MAX);

        // Live only (src keeps the real values for the inputs/release):
        // a fixed test collapses min/middle/max to the pinned value.
        const live = resolveServoLiveConfig({ min, middle, max }, fixedServoTests[i]);
        cfg.min = live.min;
        cfg.middle = live.middle;
        cfg.max = live.max;
        cfg.rate = src.rate;
        cfg.indexOfChannelToForward = src.indexOfChannelToForward ?? 255;

        src.min = min;
        src.middle = middle;
        src.max = max;
    }

    // Write servo mix rules (filter out zero-rate rules, keep valid min < max)
    const activeRules = servoRules
        .filter((r) => r.rate !== 0)
        .map((r) => ({
            targetChannel: r.targetChannel,
            inputSource: r.inputSource,
            rate: Math.min(Math.max(Math.round(r.rate), -125), 125),
            speed: Math.min(Math.max(Math.round(r.speed), 0), 255),
            min: Math.min(Math.max(Math.round(r.min), 0), 99),
            max: Math.min(Math.max(Math.round(r.max), 1), 100),
            box: Math.min(Math.max(Math.round(r.box), 0), 3),
        }))
        .map((r) => (r.min >= r.max ? { ...r, min: 0, max: 100 } : r));

    FC.SERVO_RULES = activeRules;

    mspHelper.sendServoConfigurations(() => {
        if (!saveToEeprom) {
            return;
        }
        mspHelper.sendServoMixRules(() => {
            mspHelper.writeConfiguration(false, () => {
                gui_log(i18n.getMessage("servosEepromSave"));
                usingBuiltinServoRules.value = activeRules.length === 0;
                originalConfigs.value = JSON.stringify(servoConfigs);
                originalRules.value = serializeRules(servoRules);
            });
        }, MAX_SERVO_RULES);
    });
}

function saveServoConfig() {
    updateServos(true);
}

async function onReadResources() {
    try {
        await readMixerAndResources();
        gui_log("CLI에서 서보 핀 정보를 불러왔습니다.");
    } catch (error) {
        console.error("[Servos] CLI resource read failed:", error);
    }
}

function getServoData() {
    MSP.send_message(MSPCodes.MSP_SERVO, false, false, () => {
        for (let i = 0; i < FC.SERVO_DATA.length; i++) {
            servoData[i] = FC.SERVO_DATA[i];
        }
    });
}

async function loadServoData() {
    if (!FC.CONFIG?.apiVersion) {
        isSupported.value = false;
        GUI.content_ready();
        return;
    }

    try {
        await MSP.promise(MSPCodes.MSP_MIXER_CONFIG);
        await MSP.promise(MSPCodes.MSP_SERVO_CONFIGURATIONS);
        await MSP.promise(MSPCodes.MSP_SERVO_MIX_RULES);
        await MSP.promise(MSPCodes.MSP_RC);
        await MSP.promise(MSPCodes.MSP_BOXNAMES);
        initializeUI();
    } catch (e) {
        console.error("Failed to load servo configs", e);
        isSupported.value = false;
        GUI.content_ready();
    }
}

function syncServoStateFromFc() {
    // While a fixed test is active the FC holds min = middle = max = pinned
    // value, so preserve those servos' UI configs across the re-sync;
    // otherwise releasing the test would restore the pinned value.
    const preservedFixedConfigs = servoConfigs.map((cfg, i) => (fixedServoTests[i] ? { ...cfg } : null));

    activatedServos.clear();
    servoConfigs.length = 0;
    for (let i = 0; i < MAX_SUPPORTED_SERVOS; i++) {
        if (FC.SERVO_CONFIG[i]) {
            servoConfigs.push({
                min: FC.SERVO_CONFIG[i].min,
                middle: FC.SERVO_CONFIG[i].middle,
                max: FC.SERVO_CONFIG[i].max,
                rate: FC.SERVO_CONFIG[i].rate,
                indexOfChannelToForward: FC.SERVO_CONFIG[i].indexOfChannelToForward ?? 255,
            });
        }
    }

    preservedFixedConfigs.forEach((cfg, i) => {
        if (cfg && servoConfigs[i]) {
            Object.assign(servoConfigs[i], cfg);
        }
    });

    servoRules.length = 0;
    const customRules = [];
    if (Array.isArray(FC.SERVO_RULES)) {
        for (const rule of FC.SERVO_RULES) {
            if (!rule || rule.rate === 0) {
                break;
            }
            customRules.push(rule);
        }
    }

    if (customRules.length > 0) {
        usingBuiltinServoRules.value = false;
        for (const rule of customRules) {
            servoRules.push({
                _uid: nextRuleUid++,
                targetChannel: rule.targetChannel,
                inputSource: rule.inputSource,
                rate: rule.rate,
                speed: rule.speed,
                min: rule.min,
                max: rule.max,
                box: rule.box,
            });
        }
    } else {
        usingBuiltinServoRules.value = true;
        const builtins = getBuiltinServoMixerRules(FC.MIXER_CONFIG?.mixer ?? 0, cliMixerState.isY3Vtol);
        for (const rule of builtins) {
            servoRules.push({
                _uid: nextRuleUid++,
                ...rule,
            });
        }
    }

    originalConfigs.value = JSON.stringify(servoConfigs);
    originalRules.value = serializeRules(servoRules);

    // The re-sync overwrote the FC-side pinned values with the synced ones:
    // re-apply any still-active fixed tests.
    if (anyServoFixed.value) {
        sendLiveServoConfigurations();
    }
}

// Re-sync built-in servo defaults once y3vtol detection finishes if user has not edited rules yet.
watch(
    () => cliMixerState.isY3Vtol,
    () => {
        if (isSupported.value && usingBuiltinServoRules.value && !configHasChanged.value) {
            syncServoStateFromFc();
        }
    },
);

// Live profile/mixer sync. Dual-profile firmware (y3vtol) switches servo configs
// and smix rules when the active PID profile/aircraft type changes.
const profilePolling = useProfileChangePolling("servos_profile_pull", async ({ isActive }) => {
    try {
        const mixerResponse = await MSP.promise(MSPCodes.MSP_MIXER_CONFIG);
        const cfgResponse = await MSP.promise(MSPCodes.MSP_SERVO_CONFIGURATIONS);
        const ruleResponse = await MSP.promise(MSPCodes.MSP_SERVO_MIX_RULES);
        if (!isActive()) {
            return false;
        }
        if (
            !mixerResponse ||
            !cfgResponse ||
            !ruleResponse ||
            mixerResponse.crcError ||
            cfgResponse.crcError ||
            ruleResponse.crcError
        ) {
            return false;
        }
        if (!FC.SERVO_CONFIG || FC.SERVO_CONFIG.length === 0) {
            return false;
        }

        // Temporarily suspend liveMode so synced values are not echoed back to the FC.
        const wasLiveMode = liveMode.value;
        liveMode.value = false;
        syncServoStateFromFc();
        liveMode.value = wasLiveMode;
        return true;
    } catch (error) {
        console.error("[Servos] Failed to refresh servo config after profile change:", error);
        return false;
    }
});

function initializeUI() {
    if (!FC.SERVO_CONFIG || FC.SERVO_CONFIG.length === 0) {
        isSupported.value = false;
        GUI.content_ready();
        return;
    }

    isSupported.value = true;
    syncServoStateFromFc();

    addInterval("servo_data_pull", getServoData, 50);
    // Start polling MSP_STATUS via useProfileChangePolling so profile/mixer switches refresh live.
    profilePolling.start();

    GUI.content_ready();
}

onMounted(() => {
    loadServoData();
    if (!cliMixerState.resourcesLoaded && !cliMixerState.loading) {
        readMixerAndResources().catch((err) => {
            console.warn("[Servos] Auto CLI resource read skipped/failed:", err);
        });
    }
});

onUnmounted(() => {
    // Leaving the tab must not leave a servo pinned on the FC.
    if (anyServoFixed.value) {
        fixedServoTests.fill(null);
        updateServos(false);
    }
    profilePolling.stop();
});
</script>
