<template>
    <BaseTab tab-name="adjustments">
        <div class="content_wrapper">
            <div class="tab_title">{{ $t("tabAdjustments") }}</div>
            <WikiButton docUrl="adjustments" />

            <div class="my-5 w-full">
                <div class="flex items-center justify-between gap-2 px-1 pb-3 text-xs text-muted">
                    <span>{{ $t("adjustmentsSlotsActive", { active: activeCount, total: adjustments.length }) }}</span>
                    <UButton
                        :label="showAllSlots ? $t('adjustmentsHideEmpty') : $t('adjustmentsShowAll')"
                        variant="link"
                        size="xs"
                        @click="showAllSlots = !showAllSlots"
                    />
                </div>

                <div class="flex flex-col gap-3">
                    <div
                        v-for="{ adjustment, originalIndex } in visibleAdjustments"
                        :key="originalIndex"
                        :id="`adjustment-${originalIndex}`"
                        class="rounded-lg border border-default bg-elevated/40 transition-opacity"
                        :class="{
                            'opacity-55': !adjustment.enabled,
                            'ring-1 ring-primary/50': getPreview(adjustment).active,
                        }"
                    >
                        <div class="grid grid-cols-1 lg:grid-cols-[8.5rem_1fr]">
                            <!-- Left column: slot index + mode radio buttons (rfwin style) -->
                            <div
                                class="flex flex-row flex-wrap items-center gap-3 border-b border-default bg-muted/40 p-3 lg:flex-col lg:items-stretch lg:border-r lg:border-b-0"
                            >
                                <div class="flex items-center justify-between gap-2">
                                    <span class="text-xs font-semibold text-muted">#{{ originalIndex + 1 }}</span>
                                    <span
                                        class="inline-block size-2 rounded-full"
                                        :class="
                                            getPreview(adjustment).active
                                                ? 'bg-primary'
                                                : adjustment.enabled
                                                  ? 'bg-dimmed'
                                                  : 'bg-accented'
                                        "
                                    ></span>
                                </div>

                                <div class="flex flex-row gap-2 lg:flex-col lg:gap-1.5" role="radiogroup">
                                    <label
                                        v-for="modeOpt in getModeOptions(adjustment)"
                                        :key="modeOpt.value"
                                        class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs transition-colors hover:bg-muted"
                                        :class="{
                                            'bg-primary/15 font-semibold text-primary':
                                                adjustment.uiMode === modeOpt.value,
                                        }"
                                    >
                                        <input
                                            type="radio"
                                            :name="`adj-mode-${originalIndex}`"
                                            :value="modeOpt.value"
                                            :checked="adjustment.uiMode === modeOpt.value"
                                            class="accent-primary"
                                            @change="onModeChange(adjustment, modeOpt.value)"
                                        />
                                        <span>{{ modeOpt.label }}</span>
                                    </label>
                                </div>
                            </div>

                            <!-- Right area: 3 rfwin-style rows -->
                            <div
                                class="flex flex-col divide-y divide-default"
                                :class="{ 'pointer-events-none': !adjustment.enabled }"
                            >
                                <!-- Row 1: Enable Channel + Range Slider + Min/Max inputs -->
                                <div class="grid grid-cols-1 items-center gap-3 p-3 md:grid-cols-[9rem_1fr_11.5rem]">
                                    <div class="flex flex-col gap-1">
                                        <span class="text-[11px] font-medium text-muted">
                                            {{ $t("adjustmentsColumnWhenChannel") }}
                                        </span>
                                        <div class="flex items-center gap-1.5">
                                            <USelect
                                                v-model="adjustment.auxChannelIndex"
                                                :items="auxChannelOptions"
                                                size="xs"
                                                class="min-w-0 flex-1"
                                                :disabled="!adjustment.enabled"
                                            />
                                            <span
                                                class="min-w-[3.5rem] rounded bg-muted px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-default"
                                            >
                                                {{ formatChannelUs(adjustment.auxChannelIndex) }}
                                            </span>
                                        </div>
                                        <span
                                            v-if="adjustment.enabled && adjustment.auxChannelIndex === AUTO_CHANNEL"
                                            class="text-[10px] text-primary"
                                        >
                                            {{ $t("adjustmentsAutoDetectHint") }}
                                        </span>
                                    </div>

                                    <div
                                        class="min-w-0 px-1"
                                        :title="$t('adjustmentsDoubleClickAutoRange')"
                                        @dblclick="
                                            autoSetRangeAroundChannel(
                                                adjustment,
                                                rcChannelData[adjustment.auxChannelIndex],
                                            )
                                        "
                                    >
                                        <div class="relative py-1.5">
                                            <USlider
                                                v-model="adjustment.rangeArray"
                                                :min="CHANNEL_MIN"
                                                :max="CHANNEL_MAX"
                                                :step="CHANNEL_STEP"
                                                :disabled="!adjustment.enabled"
                                            />
                                            <div
                                                v-if="rcChannelData[adjustment.auxChannelIndex] !== undefined"
                                                class="pointer-events-none absolute top-1/2 z-10 h-5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-error shadow-sm"
                                                :style="{
                                                    left:
                                                        channelPercent(rcChannelData[adjustment.auxChannelIndex]) + '%',
                                                }"
                                            ></div>
                                        </div>
                                        <div class="relative mt-0.5 h-4">
                                            <span
                                                v-for="pip in pipValues"
                                                :key="pip"
                                                class="absolute -translate-x-1/2 text-[10px] tabular-nums text-muted"
                                                :style="{ left: channelPercent(pip) + '%' }"
                                            >
                                                {{ pip }}
                                            </span>
                                        </div>
                                    </div>

                                    <div class="flex items-center justify-end gap-1.5">
                                        <UInputNumber
                                            :model-value="adjustment.range.start"
                                            size="xs"
                                            orientation="vertical"
                                            class="w-20"
                                            :disabled="!adjustment.enabled"
                                            :min="CHANNEL_MIN"
                                            :max="adjustment.range.end"
                                            :step="CHANNEL_STEP"
                                            @update:model-value="
                                                setChannelRange(adjustment, $event, adjustment.range.end)
                                            "
                                        />
                                        <span class="text-xs text-muted">–</span>
                                        <UInputNumber
                                            :model-value="adjustment.range.end"
                                            size="xs"
                                            orientation="vertical"
                                            class="w-20"
                                            :disabled="!adjustment.enabled"
                                            :min="adjustment.range.start"
                                            :max="CHANNEL_MAX"
                                            :step="CHANNEL_STEP"
                                            @update:model-value="
                                                setChannelRange(adjustment, adjustment.range.start, $event)
                                            "
                                        />
                                    </div>
                                </div>

                                <!-- Row 2: Value / Via Channel + Live Position Indicator -->
                                <div class="grid grid-cols-1 items-center gap-3 p-3 md:grid-cols-[9rem_1fr_11.5rem]">
                                    <div class="flex flex-col gap-1">
                                        <span class="text-[11px] font-medium text-muted">
                                            {{ $t("adjustmentsColumnViaChannel") }}
                                        </span>
                                        <div class="flex items-center gap-1.5">
                                            <USelect
                                                v-model="adjustment.auxSwitchChannelIndex"
                                                :items="auxChannelOptions"
                                                size="xs"
                                                class="min-w-0 flex-1"
                                                :disabled="!adjustment.enabled"
                                            />
                                            <span
                                                class="min-w-[3.5rem] rounded bg-muted px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-default"
                                            >
                                                {{ formatChannelUs(adjustment.auxSwitchChannelIndex) }}
                                            </span>
                                        </div>
                                        <span
                                            v-if="
                                                adjustment.enabled && adjustment.auxSwitchChannelIndex === AUTO_CHANNEL
                                            "
                                            class="text-[10px] text-primary"
                                        >
                                            {{ $t("adjustmentsAutoDetectHint") }}
                                        </span>
                                    </div>

                                    <div class="min-w-0 px-1">
                                        <div class="relative h-3 rounded-full bg-muted">
                                            <!-- Step mode visual zones: <1300 (-), 1300..1700 (0), >1700 (+) -->
                                            <template v-if="adjustment.mode === 'step'">
                                                <div
                                                    class="absolute inset-y-0 left-0 rounded-l-full bg-warning/25"
                                                    :style="{ width: channelPercent(1300) + '%' }"
                                                ></div>
                                                <div
                                                    class="absolute inset-y-0 right-0 rounded-r-full bg-success/25"
                                                    :style="{ width: 100 - channelPercent(1700) + '%' }"
                                                ></div>
                                            </template>
                                            <!-- Absolute mode active mapping zone: 1000..2000 -->
                                            <template v-else-if="adjustment.mode === 'absolute'">
                                                <div
                                                    class="absolute inset-y-0 rounded-full bg-primary/25"
                                                    :style="{
                                                        left: channelPercent(1000) + '%',
                                                        width: channelPercent(2000) - channelPercent(1000) + '%',
                                                    }"
                                                ></div>
                                            </template>
                                            <div
                                                v-if="rcChannelData[adjustment.auxSwitchChannelIndex] !== undefined"
                                                class="pointer-events-none absolute top-1/2 z-10 h-5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-error shadow-sm"
                                                :style="{
                                                    left:
                                                        channelPercent(
                                                            rcChannelData[adjustment.auxSwitchChannelIndex],
                                                        ) + '%',
                                                }"
                                            ></div>
                                        </div>
                                        <div class="relative mt-1 h-4">
                                            <span
                                                v-for="pip in pipValues"
                                                :key="pip"
                                                class="absolute -translate-x-1/2 text-[10px] tabular-nums text-muted"
                                                :style="{ left: channelPercent(pip) + '%' }"
                                            >
                                                {{ pip }}
                                            </span>
                                        </div>
                                    </div>

                                    <div class="flex items-center justify-end gap-2 text-xs">
                                        <span class="text-muted">{{ $t("adjustmentsAppliedValue") }}</span>
                                        <span
                                            class="min-w-[4rem] rounded px-2 py-0.5 text-right font-mono text-xs font-semibold tabular-nums"
                                            :class="
                                                getPreview(adjustment).active
                                                    ? 'bg-primary/15 text-primary'
                                                    : 'bg-muted text-muted'
                                            "
                                        >
                                            {{ getPreview(adjustment).label }}
                                        </span>
                                    </div>
                                </div>

                                <!-- Row 3: Function + Absolute Min/Max Value Slider (or Step/Selection hint) -->
                                <div class="grid grid-cols-1 items-center gap-3 p-3 md:grid-cols-[13rem_1fr_11.5rem]">
                                    <div class="flex flex-col gap-1">
                                        <span class="text-[11px] font-medium text-muted">
                                            {{ $t("adjustmentsColumnThenApplyFunction") }}
                                        </span>
                                        <USelectMenu
                                            v-model="adjustment.adjustmentFunction"
                                            value-key="value"
                                            :items="sortedFunctions"
                                            :disabled="!adjustment.enabled"
                                            searchable
                                            size="xs"
                                            class="w-full"
                                            @update:model-value="onFunctionChange(adjustment)"
                                        />
                                    </div>

                                    <template v-if="adjustment.mode === 'absolute'">
                                        <div class="min-w-0 px-1">
                                            <div class="relative py-1.5">
                                                <USlider
                                                    v-model="adjustment.valueRangeArray"
                                                    :min="adjustment.valueBounds.min"
                                                    :max="adjustment.valueBounds.max"
                                                    :step="1"
                                                    :disabled="!adjustment.enabled"
                                                />
                                                <div
                                                    v-if="
                                                        getPreview(adjustment).active &&
                                                        getPreview(adjustment).value !== null
                                                    "
                                                    class="pointer-events-none absolute top-1/2 z-10 h-5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-error shadow-sm"
                                                    :style="{
                                                        left:
                                                            valuePercent(
                                                                getPreview(adjustment).value,
                                                                adjustment.valueBounds.min,
                                                                adjustment.valueBounds.max,
                                                            ) + '%',
                                                    }"
                                                ></div>
                                            </div>
                                            <div
                                                class="mt-0.5 flex items-center justify-between text-[10px] tabular-nums text-muted"
                                            >
                                                <span>{{ adjustment.valueBounds.min }}</span>
                                                <span class="inline-flex items-center gap-1">
                                                    {{ $t("adjustmentsColumnAdjustmentCenter") }}:
                                                    <strong>{{ adjustment.adjustmentCenter }}</strong>
                                                    <HelpIcon :text="$t('adjustmentsCenterHelp')" />
                                                    · {{ $t("adjustmentsColumnAdjustmentScale") }}:
                                                    <strong>±{{ adjustment.adjustmentScale }}</strong>
                                                    <HelpIcon :text="$t('adjustmentsScaleHelp')" />
                                                </span>
                                                <span>{{ adjustment.valueBounds.max }}</span>
                                            </div>
                                        </div>

                                        <div class="flex items-center justify-end gap-1.5">
                                            <UInputNumber
                                                :model-value="adjustment.valueMin"
                                                size="xs"
                                                orientation="vertical"
                                                class="w-20"
                                                :disabled="!adjustment.enabled"
                                                :min="VALUE_MIN"
                                                :max="adjustment.valueMax"
                                                :step="1"
                                                :aria-label="$t('adjustmentsMin')"
                                                @update:model-value="
                                                    setValueMinMax(adjustment, $event, adjustment.valueMax)
                                                "
                                            />
                                            <span class="text-xs text-muted">–</span>
                                            <UInputNumber
                                                :model-value="adjustment.valueMax"
                                                size="xs"
                                                orientation="vertical"
                                                class="w-20"
                                                :disabled="!adjustment.enabled"
                                                :min="adjustment.valueMin"
                                                :max="VALUE_MAX"
                                                :step="1"
                                                :aria-label="$t('adjustmentsMax')"
                                                @update:model-value="
                                                    setValueMinMax(adjustment, adjustment.valueMin, $event)
                                                "
                                            />
                                        </div>
                                    </template>

                                    <div v-else class="text-xs text-muted md:col-span-2">
                                        <span v-if="adjustment.mode === 'step'">
                                            {{ $t("adjustmentsStepRangeHint") }}
                                        </span>
                                        <span v-else-if="adjustment.mode === 'selection'">
                                            {{ $t("adjustmentsSelectionRangeHint") }}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div class="content_toolbar toolbar_fixed_bottom flex items-center gap-2">
            <UButton
                :label="$t('adjustmentsRevert')"
                variant="outline"
                color="neutral"
                :disabled="!hasChanges"
                @click="revertAdjustments"
            />
            <UButton :label="$t('adjustmentsSave')" :disabled="!hasChanges" @click="saveAdjustments" />
        </div>
    </BaseTab>
</template>

<script setup>
import { onMounted, nextTick } from "vue";
import BaseTab from "./BaseTab.vue";
import WikiButton from "../elements/WikiButton.vue";
import HelpIcon from "@/components/elements/HelpIcon.vue";
import GUI from "../../js/gui";
import { useTranslation } from "i18next-vue";
import { useAdjustmentsState } from "@/composables/adjustments/useAdjustmentsState";
import {
    useAdjustmentsData,
    CHANNEL_MIN,
    CHANNEL_MAX,
    CHANNEL_STEP,
    AUTO_CHANNEL,
    VALUE_MIN,
    VALUE_MAX,
    calcAdjustmentPreview,
} from "@/composables/adjustments/useAdjustmentsData";
import { useAdjustmentsSave } from "@/composables/adjustments/useAdjustmentsSave";
import { useAdjustmentsPolling } from "@/composables/adjustments/useAdjustmentsPolling";

const { t } = useTranslation();

const { adjustments, hasChanges, storeOriginals, showAllSlots, activeCount, visibleAdjustments } =
    useAdjustmentsState();
const {
    supportsAbsolute,
    auxChannelOptions,
    sortedFunctions,
    pipValues,
    channelPercent,
    valuePercent,
    onModeChange,
    onFunctionChange,
    setChannelRange,
    autoSetRangeAroundChannel,
    setValueMinMax,
    loadMSPData,
    initializeAdjustments,
} = useAdjustmentsData(adjustments, t);
const { saveAdjustments } = useAdjustmentsSave(adjustments, storeOriginals, t);
const { rcChannelData, startRcDataPolling } = useAdjustmentsPolling(adjustments);

const getModeOptions = (adjustment) => {
    const opts = [{ value: "off", label: t("adjustmentsModeOff") }];
    if (adjustment.isSelectionOnly) {
        opts.push({ value: "selection", label: t("adjustmentsModeSelection") });
    } else {
        if (supportsAbsolute.value) {
            opts.push({ value: "absolute", label: t("adjustmentsModeAbsolute") });
        }
        opts.push({ value: "step", label: t("adjustmentsModeStep") });
    }
    return opts;
};

const formatChannelUs = (channelIndex) => {
    if (channelIndex === AUTO_CHANNEL) {
        return "...";
    }
    const val = rcChannelData[channelIndex];
    return val !== undefined ? `${val}µs` : "-";
};

const getPreview = (adjustment) => {
    return calcAdjustmentPreview(
        adjustment,
        rcChannelData[adjustment.auxChannelIndex],
        rcChannelData[adjustment.auxSwitchChannelIndex],
    );
};

const revertAdjustments = () => {
    initializeAdjustments();
    storeOriginals();
};

onMounted(async () => {
    await loadMSPData();
    initializeAdjustments();
    storeOriginals();
    await nextTick();
    startRcDataPolling();
    GUI.content_ready();
});
</script>
