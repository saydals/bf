<template>
    <AutopilotRescueTab v-if="autopilot" />
    <BaseTab v-else tab-name="rescue_tuning">
        <div class="content_wrapper">
            <div class="tab_title">{{ $t("tabRescueTuning") }}</div>
            <div v-if="preview" class="mb-3 rounded-md border border-default p-3 text-sm" role="status">
                <p v-if="!online">{{ $t("y3Preview", { defaultValue: y3Preview.message }) }}</p>
                <p v-else-if="busy">{{ $t("y3Loading", { defaultValue: y3Loading.message }) }}</p>
                <p v-else class="text-error">{{ $t("y3LoadError", { defaultValue: y3LoadError.message }) }}</p>
            </div>
            <div>
                <p class="mb-3 text-sm">{{ $t("y3Intro") }}</p>
                <div class="flex flex-wrap gap-2 mb-4">
                    <UButton
                        v-for="section in sections"
                        :key="section.title"
                        :label="$t(section.title)"
                        variant="soft"
                        size="sm"
                        @click="jump(section.title)"
                    />
                </div>
                <div class="flex flex-col gap-4 pb-16">
                    <section v-for="section in sections" :id="section.title" :key="section.title">
                        <UiBox :title="$t(section.title)" type="neutral">
                            <!-- Section 1 (Shared: Airplane & Tricopter columns, 2-column grid with center divider) -->
                            <template v-if="section.modes.length === 2">
                                <div class="grid grid-cols-1 lg:grid-cols-2 pb-2 text-xs font-semibold text-muted">
                                    <div
                                        class="grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] sm:grid-cols-[minmax(0,1fr)_7.5rem_7.5rem] items-center gap-2 lg:pr-5"
                                    >
                                        <div />
                                        <div class="text-center">{{ $t("y3_fw") }}</div>
                                        <div class="text-center">{{ $t("y3_mc") }}</div>
                                    </div>
                                    <div
                                        class="hidden lg:grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] sm:grid-cols-[minmax(0,1fr)_7.5rem_7.5rem] items-center gap-2 lg:border-l lg:border-default lg:pl-5"
                                    >
                                        <div />
                                        <div class="text-center">{{ $t("y3_fw") }}</div>
                                        <div class="text-center">{{ $t("y3_mc") }}</div>
                                    </div>
                                </div>
                                <template v-for="group in section.groups" :key="group.title">
                                    <h3 class="mt-3 mb-1 text-xs font-semibold uppercase tracking-wide text-primary">
                                        {{ $t(group.title) }}
                                    </h3>
                                    <div class="grid grid-cols-1 lg:grid-cols-2">
                                        <div
                                            v-for="(field, index) in group.fields"
                                            :key="field.cli"
                                            :class="[
                                                'grid grid-cols-[minmax(0,1fr)_6.5rem_6.5rem] sm:grid-cols-[minmax(0,1fr)_7.5rem_7.5rem] items-center gap-2 border-t border-default py-1.5 min-w-0',
                                                index % 2 === 1 ? 'lg:border-l lg:border-default lg:pl-5' : 'lg:pr-5',
                                            ]"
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
                                            <div v-for="mode in section.modes" :key="mode" class="min-w-0">
                                                <div v-if="preview || !settings" class="text-xs text-muted">
                                                    <span
                                                        class="inline-block w-full rounded-md border border-default px-2 py-1 text-center"
                                                    >
                                                        {{
                                                            field.options?.join(" / ") ||
                                                            `${field.min / field.scale} – ${field.max / field.scale}`
                                                        }}
                                                    </span>
                                                </div>
                                                <USelect
                                                    v-else-if="field.options"
                                                    v-model="settings[mode][field.cli]"
                                                    :aria-label="`${$t(`y3_${mode}`)} ${$t(field.label)}`"
                                                    :items="field.options.map((label, value) => ({ label, value }))"
                                                    class="w-full"
                                                    size="xs"
                                                    :disabled="busy"
                                                />
                                                <UInputNumber
                                                    v-else
                                                    :model-value="settings[mode][field.cli] / field.scale"
                                                    :aria-label="`${$t(`y3_${mode}`)} ${$t(field.label)}`"
                                                    :min="field.min / field.scale"
                                                    :max="field.max / field.scale"
                                                    :step="1 / field.scale"
                                                    :format-options="{ maximumFractionDigits: 2 }"
                                                    :disabled="busy"
                                                    orientation="vertical"
                                                    size="xs"
                                                    class="w-full"
                                                    @update:model-value="update(mode, field, $event)"
                                                />
                                                <p
                                                    v-if="
                                                        !preview &&
                                                        settings &&
                                                        !validField(field, settings[mode][field.cli])
                                                    "
                                                    class="text-xs text-error mt-0.5"
                                                >
                                                    {{ field.min / field.scale }} – {{ field.max / field.scale }}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </template>
                            </template>

                            <!-- Sections 2 & 3 (Airplane-only / Tricopter-only: compact 2-column layout) -->
                            <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-4">
                                <div v-for="group in section.groups" :key="group.title" class="min-w-0">
                                    <h3 class="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">
                                        {{ $t(group.title) }}
                                    </h3>
                                    <div
                                        v-for="field in group.fields"
                                        :key="field.cli"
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
                                        <div
                                            v-for="mode in section.modes"
                                            :key="mode"
                                            class="w-36 sm:w-40 shrink-0 text-right"
                                        >
                                            <div v-if="preview || !settings" class="text-xs text-muted">
                                                <span
                                                    class="inline-block w-full rounded-md border border-default px-2.5 py-1 text-center"
                                                >
                                                    {{
                                                        field.options?.join(" / ") ||
                                                        `${field.min / field.scale} – ${field.max / field.scale}`
                                                    }}
                                                </span>
                                            </div>
                                            <USelect
                                                v-else-if="field.options"
                                                v-model="settings[mode][field.cli]"
                                                :aria-label="`${$t(`y3_${mode}`)} ${$t(field.label)}`"
                                                :items="field.options.map((label, value) => ({ label, value }))"
                                                class="w-full"
                                                size="xs"
                                                :disabled="busy"
                                            />
                                            <UInputNumber
                                                v-else
                                                :model-value="settings[mode][field.cli] / field.scale"
                                                :aria-label="`${$t(`y3_${mode}`)} ${$t(field.label)}`"
                                                :min="field.min / field.scale"
                                                :max="field.max / field.scale"
                                                :step="1 / field.scale"
                                                :format-options="{ maximumFractionDigits: 2 }"
                                                :disabled="busy"
                                                orientation="vertical"
                                                size="xs"
                                                class="w-full"
                                                @update:model-value="update(mode, field, $event)"
                                            />
                                            <p
                                                v-if="
                                                    !preview &&
                                                    settings &&
                                                    !validField(field, settings[mode][field.cli])
                                                "
                                                class="text-xs text-error mt-0.5 text-left"
                                            >
                                                {{ field.min / field.scale }} – {{ field.max / field.scale }}
                                            </p>
                                            <p
                                                v-if="!preview && settings && field.pitch"
                                                class="text-xs text-muted mt-0.5 text-left"
                                            >
                                                → {{ pidToPitchDeg(settings[mode][field.cli]) }}°
                                                <span
                                                    v-if="isDescentPitch(settings[mode][field.cli])"
                                                    class="text-error"
                                                >
                                                    {{ $t("rescueTuningPitchDescentWarning") }}
                                                </span>
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </UiBox>
                    </section>
                </div>
            </div>
            <div class="content_toolbar toolbar_fixed_bottom flex items-center gap-2">
                <span v-if="!preview && !valid" role="alert" class="text-xs text-error">{{ $t("y3Invalid") }}</span>
                <span
                    v-else-if="!preview && message && !(dirty && message === 'y3Saved')"
                    role="status"
                    class="text-xs"
                >
                    {{ $t(message) }}
                </span>
                <UButton
                    :label="$t('pidTuningButtonRefresh')"
                    :disabled="!online || busy"
                    variant="soft"
                    @click="refresh"
                />
                <UButton :label="$t('save')" :disabled="!dirty || !valid || busy" @click="save" />
            </div>
        </div>

        <UModal v-model:open="helpModalOpen" :title="helpModalTitle" :ui="{ content: 'sm:max-w-2xl' }">
            <template #body>
                <div v-if="activeHelpField" class="flex flex-col gap-4 text-sm leading-relaxed">
                    <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
                        <code class="rounded bg-elevated px-2 py-0.5">{{ activeHelpField.cli }}</code>
                        <span class="rounded border border-default px-2 py-0.5">
                            {{
                                activeHelpField.options?.join(" / ") ||
                                `${activeHelpField.min / activeHelpField.scale} – ${activeHelpField.max / activeHelpField.scale}${activeHelpField.unit ? ` ${activeHelpField.unit}` : ""}`
                            }}
                        </span>
                    </div>

                    <template v-if="activeHelpField.split">
                        <div class="rounded-md border border-default p-3">
                            <div class="mb-1 text-xs font-semibold text-primary">{{ $t("y3_fw") }}</div>
                            <p class="whitespace-pre-line">{{ $t(`${activeHelpField.label}_fw`) }}</p>
                        </div>
                        <div class="rounded-md border border-default p-3">
                            <div class="mb-1 text-xs font-semibold text-primary">{{ $t("y3_mc") }}</div>
                            <p class="whitespace-pre-line">{{ $t(`${activeHelpField.label}_mc`) }}</p>
                        </div>
                    </template>
                    <p v-else class="whitespace-pre-line">
                        {{ $t(activeHelpField.help || `${activeHelpField.label}Help`) }}
                    </p>
                </div>
            </template>
            <template #footer>
                <div class="flex w-full justify-end">
                    <UButton :label="$t('close')" color="neutral" variant="soft" @click="helpModalOpen = false" />
                </div>
            </template>
        </UModal>
    </BaseTab>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import BaseTab from "./BaseTab.vue";
import AutopilotRescueTab from "./AutopilotRescueTab.vue";
import UiBox from "../elements/UiBox.vue";
import { useY3Rescue } from "@/composables/useY3Rescue";
import { pidToPitchDeg, isDescentPitch } from "@/js/rescueMapping";
import { rescueSections, validField } from "@/js/y3Rescue";
import { i18n } from "@/js/localization";
import { y3Preview, y3Loading, y3LoadError } from "../../../locales/en/messages.json";

const { autopilot, settings, online, readable, busy, dirty, valid, message, refresh, save } = useY3Rescue();
const preview = computed(() => !online.value || !readable.value);
const sections = computed(() => rescueSections(preview.value || !!settings.value?.mag));

/** @type {import("vue").Ref<import("@/js/y3Rescue").RescueField | null>} */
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
    const label = i18n.getMessage(activeHelpField.value.label);
    return activeHelpField.value.unit ? `${label} (${activeHelpField.value.unit})` : label;
});

/** @param {import("@/js/y3Rescue").RescueField} field */
function openHelp(field) {
    activeHelpField.value = field;
}

/** @param {string} id */
function jump(id) {
    document.getElementById(id)?.scrollIntoView({ block: "start" });
}

/**
 * @param {import("@/js/y3Rescue").Vehicle} mode
 * @param {import("@/js/y3Rescue").RescueField} field
 * @param {number | null} value
 */
function update(mode, field, value) {
    if (settings.value && !busy.value) {
        settings.value[mode][field.cli] = value == null ? NaN : Math.round(value * field.scale);
    }
}
</script>
