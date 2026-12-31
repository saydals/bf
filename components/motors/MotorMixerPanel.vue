<template>
    <UiBox title="모터 믹서 (CLI mmix)">
        <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                    현재 믹서:
                    <strong class="text-default">{{ currentMixerName }}</strong>
                    <span v-if="isFixedMultirotor" class="ml-1 text-orange-500">
                        (멀티콥터 고정 규칙 — 할당 모터 잠금)
                    </span>
                </span>
                <div class="flex items-center gap-2">
                    <UButton
                        size="xs"
                        variant="soft"
                        icon="i-lucide-refresh-cw"
                        label="CLI에서 읽기"
                        :loading="cliMixerState.loading"
                        :disabled="cliMixerState.saving"
                        @click="onReadFromCli"
                    />
                    <UButton
                        size="xs"
                        variant="outline"
                        color="neutral"
                        label="믹서 초기화"
                        :disabled="cliMixerState.loading || cliMixerState.saving || isFixedMultirotor"
                        @click="onReset"
                    />
                    <UButton
                        size="xs"
                        label="믹서 저장 (재부팅)"
                        :loading="cliMixerState.saving"
                        :disabled="cliMixerState.loading || !hasChanges || isFixedMultirotor"
                        @click="onSave"
                    />
                </div>
            </div>

            <div class="text-[11px] text-muted">
                펌웨어 <code>mmix</code> 형식:
                <code>mmix &lt;cliIndex&gt; &lt;throttle&gt; &lt;roll&gt; &lt;pitch&gt; &lt;yaw&gt;</code>
                · <strong>읽기</strong>는 재부팅 없이(STX/ETX 비대화형 CLI) 수행되며,
                <strong>저장/초기화</strong> 시에만 FC가 재부팅됩니다.
            </div>

            <div v-if="cliMixerState.error" class="text-xs text-red-500">오류: {{ cliMixerState.error }}</div>

            <div v-if="hasThrottleGapWarning" class="text-xs text-orange-500">
                주의: <code>throttle = 0</code> 인 모터 뒤의 규칙은 펌웨어에서 무시됩니다.
            </div>

            <div class="overflow-x-auto">
                <table class="w-full text-xs border-collapse">
                    <thead>
                        <tr class="border-b border-(--ui-border) text-muted">
                            <th class="text-left py-1.5 px-2 font-semibold">모터 (CLI)</th>
                            <th class="text-left py-1.5 px-2 font-semibold">상태 / 핀</th>
                            <th class="text-center py-1.5 px-1 font-semibold">Throttle</th>
                            <th class="text-center py-1.5 px-1 font-semibold">Roll</th>
                            <th class="text-center py-1.5 px-1 font-semibold">Pitch</th>
                            <th class="text-center py-1.5 px-1 font-semibold">Yaw</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="(row, idx) in rows"
                            :key="idx"
                            class="border-b border-(--ui-border)/60 last:border-b-0 transition-opacity"
                            :class="isRowDisabled(idx) ? 'opacity-45 bg-(--ui-bg-muted)/40' : ''"
                        >
                            <td class="py-1.5 px-2 whitespace-nowrap font-medium">
                                Motor {{ idx + 1 }}
                                <span class="text-[10px] text-muted font-normal">(CLI {{ idx }})</span>
                            </td>
                            <td class="py-1.5 px-2 whitespace-nowrap">
                                <span v-if="!hasPin(idx)" class="text-[11px] text-muted">
                                    FC 핀 없음 ({{ resourceLabel(idx) }})
                                </span>
                                <span v-else-if="isMotorLocked(idx)" class="text-[11px] text-orange-500">
                                    고정 잠금
                                    <span v-if="cliMixerState.resourcesLoaded" class="text-muted">
                                        ({{ resourceLabel(idx) }})
                                    </span>
                                </span>
                                <span v-else-if="isY3VtolTailMotor(idx)" class="text-[11px] text-orange-500">
                                    독립 제어 (Transition 탭)
                                    <span v-if="cliMixerState.resourcesLoaded" class="text-muted">
                                        ({{ resourceLabel(idx) }})
                                    </span>
                                </span>
                                <span v-else-if="row.throttle === 0" class="text-[11px] text-muted">
                                    none (미할당)
                                    <span v-if="cliMixerState.resourcesLoaded">({{ resourceLabel(idx) }})</span>
                                </span>
                                <span v-else-if="isUsingBuiltinDefaults" class="text-[11px] text-sky-500">
                                    기본값 (내장)
                                    <span v-if="cliMixerState.resourcesLoaded" class="text-muted">
                                        ({{ resourceLabel(idx) }})
                                    </span>
                                </span>
                                <span v-else class="text-[11px] text-emerald-500">
                                    커스텀 활성
                                    <span v-if="cliMixerState.resourcesLoaded" class="text-muted">
                                        ({{ resourceLabel(idx) }})
                                    </span>
                                </span>
                            </td>
                            <td class="py-1 px-1">
                                <UInputNumber
                                    v-model="row.throttle"
                                    :min="-2"
                                    :max="2"
                                    :step="0.05"
                                    size="xs"
                                    :disabled="isRowDisabled(idx)"
                                    :format-options="{ minimumFractionDigits: 2, maximumFractionDigits: 3 }"
                                    class="w-24 mx-auto"
                                />
                            </td>
                            <td class="py-1 px-1">
                                <UInputNumber
                                    v-model="row.roll"
                                    :min="-2"
                                    :max="2"
                                    :step="0.05"
                                    size="xs"
                                    :disabled="isRowDisabled(idx)"
                                    :format-options="{ minimumFractionDigits: 2, maximumFractionDigits: 3 }"
                                    class="w-24 mx-auto"
                                />
                            </td>
                            <td class="py-1 px-1">
                                <UInputNumber
                                    v-model="row.pitch"
                                    :min="-2"
                                    :max="2"
                                    :step="0.05"
                                    size="xs"
                                    :disabled="isRowDisabled(idx)"
                                    :format-options="{ minimumFractionDigits: 2, maximumFractionDigits: 3 }"
                                    class="w-24 mx-auto"
                                />
                            </td>
                            <td class="py-1 px-1">
                                <UInputNumber
                                    v-model="row.yaw"
                                    :min="-2"
                                    :max="2"
                                    :step="0.05"
                                    size="xs"
                                    :disabled="isRowDisabled(idx)"
                                    :format-options="{ minimumFractionDigits: 2, maximumFractionDigits: 3 }"
                                    class="w-24 mx-auto"
                                />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div v-if="isY3VtolTriMode" class="text-[11px] text-orange-500">
                Y3 VTOL 트리콥터: Motor 3 (CLI 2)는 <code>mmix</code>와 무관하게 펌웨어에서 독립 제어됩니다. 설정은
                <strong>Transition</strong> 탭(<code>vtol_tail_*</code>)에서 조정하세요.
            </div>

            <div class="text-[11px] text-muted">
                예시 — 차동추력 비행기: Motor 1 (CLI 0) <code>1.00 / 0 / 0 / 0.50</code>, Motor 2 (CLI 1)
                <code>1.00 / 0 / 0 / -0.50</code>.
                <span v-if="!cliMixerState.loaded" class="ml-1">
                    (아직 CLI에서 읽지 않았습니다 — 우측 상단 <strong>CLI에서 읽기</strong>를 눌러 현재 값을
                    불러오세요.)
                </span>
            </div>
        </div>
    </UiBox>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from "vue";
import UiBox from "@/components/elements/UiBox.vue";
import { mixerList } from "@/js/model";
import { gui_log } from "@/js/gui_log";
import { useCliPassthrough, getBuiltinMotorMixerRules } from "@/composables/useCliPassthrough";

const props = defineProps({
    mixerMode: {
        type: Number,
        required: true,
    },
});

const MAX_DISPLAY_MOTORS = 4;

// 1-based MSP mixer IDs with fixed multirotor motor rules that must stay locked.
// MIXER_TRI (1) and MIXER_CUSTOM_TRI (25) remain editable for Y3 tiltrotor tuning.
const FIXED_MULTIROTOR_MIXERS = new Set([
    2, // MIXER_QUADP
    3, // MIXER_QUADX
    4, // MIXER_BICOPTER
    6, // MIXER_Y6
    7, // MIXER_HEX6
    9, // MIXER_Y4
    10, // MIXER_HEX6X
    11, // MIXER_OCTOX8
    12, // MIXER_OCTOFLATP
    13, // MIXER_OCTOFLATX
    17, // MIXER_VTAIL4
    18, // MIXER_HEX6H
    20, // MIXER_DUALCOPTER
    21, // MIXER_SINGLECOPTER
    22, // MIXER_ATAIL4
    26, // MIXER_QUADX_1234
    27, // MIXER_OCTOX8P
]);

const { cliMixerState, readMixerAndResources, saveMotorMixer, resetMotorMixer, isMotorResourceAvailable } =
    useCliPassthrough();

const rows = reactive(
    Array.from({ length: MAX_DISPLAY_MOTORS }, (_, index) => ({
        index,
        throttle: 0,
        roll: 0,
        pitch: 0,
        yaw: 0,
    })),
);

const originalSnapshot = ref(JSON.stringify(rows));

const currentMixerMeta = computed(() => {
    const idx = props.mixerMode - 1;
    return idx >= 0 && idx < mixerList.length ? mixerList[idx] : null;
});

const currentMixerName = computed(() => currentMixerMeta.value?.name ?? `Unknown (${props.mixerMode})`);

const isFixedMultirotor = computed(() => FIXED_MULTIROTOR_MIXERS.has(props.mixerMode));

const lockedMotorCount = computed(() => {
    if (!isFixedMultirotor.value) {
        return 0;
    }
    return Math.min(currentMixerMeta.value?.motors ?? 0, MAX_DISPLAY_MOTORS);
});

const hasPin = (index0Based) => isMotorResourceAvailable(index0Based + 1);

const resourceLabel = (index0Based) => {
    if (!cliMixerState.resourcesLoaded) {
        return "-";
    }
    return cliMixerState.motorResources[index0Based + 1] ?? "NONE";
};

const isY3VtolTriMode = computed(() => cliMixerState.isY3Vtol && (props.mixerMode === 1 || props.mixerMode === 25));

const isY3VtolTailMotor = (index0Based) => isY3VtolTriMode.value && index0Based === 2;

const isMotorLocked = (index0Based) => index0Based < lockedMotorCount.value;

const isRowDisabled = (index0Based) =>
    !hasPin(index0Based) || isMotorLocked(index0Based) || isY3VtolTailMotor(index0Based);

const hasChanges = computed(() => JSON.stringify(rows) !== originalSnapshot.value);

const hasThrottleGapWarning = computed(() => {
    let seenZero = false;
    for (let i = 0; i < rows.length; i++) {
        if (isRowDisabled(i)) {
            continue;
        }
        if (rows[i].throttle === 0) {
            seenZero = true;
        } else if (seenZero) {
            return true;
        }
    }
    return false;
});

const isUsingBuiltinDefaults = computed(() => cliMixerState.motorMixerRules.length === 0);

function syncRowsFromCache() {
    const sourceRules =
        cliMixerState.motorMixerRules.length > 0
            ? cliMixerState.motorMixerRules
            : getBuiltinMotorMixerRules(props.mixerMode, cliMixerState.isY3Vtol);

    for (let i = 0; i < MAX_DISPLAY_MOTORS; i++) {
        const rule = sourceRules.find((r) => r.index === i);
        rows[i].throttle = rule?.throttle ?? 0;
        rows[i].roll = rule?.roll ?? 0;
        rows[i].pitch = rule?.pitch ?? 0;
        rows[i].yaw = rule?.yaw ?? 0;
    }
    originalSnapshot.value = JSON.stringify(rows);
}

watch(
    [() => cliMixerState.motorMixerRules, () => cliMixerState.isY3Vtol, () => props.mixerMode],
    () => {
        syncRowsFromCache();
    },
    { deep: true, immediate: true },
);

watch(
    () => props.mixerMode,
    (newMode, oldMode) => {
        if (oldMode !== undefined && newMode !== oldMode && !cliMixerState.loading && !cliMixerState.saving) {
            onReadFromCli();
        }
    },
);

async function onReadFromCli() {
    try {
        await readMixerAndResources();
        syncRowsFromCache();
        gui_log("CLI에서 모터 믹서(mmix) 및 핀 정보를 불러왔습니다.");
    } catch (error) {
        console.error("[MotorMixer] CLI read failed:", error);
    }
}

async function onSave() {
    try {
        await saveMotorMixer(rows.map((r) => ({ ...r })));
        originalSnapshot.value = JSON.stringify(rows);
        gui_log("모터 믹서(mmix)를 저장하고 FC를 재부팅했습니다.");
    } catch (error) {
        console.error("[MotorMixer] CLI save failed:", error);
    }
}

async function onReset() {
    try {
        await resetMotorMixer();
        syncRowsFromCache();
        gui_log("커스텀 모터 믹서(mmix reset)를 초기화하고 FC를 재부팅했습니다.");
    } catch (error) {
        console.error("[MotorMixer] CLI reset failed:", error);
    }
}
onMounted(() => {
    if (!cliMixerState.loaded && !cliMixerState.loading) {
        onReadFromCli();
    }
});
</script>
