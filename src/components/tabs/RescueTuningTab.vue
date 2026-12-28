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
                            <template v-for="group in section.groups" :key="group.title">
                                <h3 class="text-sm font-semibold text-primary">{{ $t(group.title) }}</h3>
                                <div
                                    v-for="field in group.fields"
                                    :key="field.cli"
                                    class="grid grid-cols-2 gap-3 border-t border-default py-2 md:grid-cols-3"
                                >
                                    <div
                                        :class="
                                            section.modes.length === 2 ? 'col-span-2 md:col-span-1' : 'md:col-span-2'
                                        "
                                    >
                                        <div class="text-sm font-medium">
                                            {{ $t(field.label) }} {{ field.unit && `(${field.unit})` }}
                                        </div>
                                        <code class="text-xs text-muted break-all">{{ field.cli }}</code>
                                        <p v-if="!field.split" class="mt-1 text-xs text-muted">
                                            {{ $t(field.help || `${field.label}Help`) }}
                                        </p>
                                    </div>
                                    <div v-for="mode in section.modes" :key="mode" class="min-w-0">
                                        <div v-if="section.modes.length === 2" class="text-xs font-semibold mb-1">
                                            {{ $t(`y3_${mode}`) }}
                                        </div>
                                        <div v-if="preview || !settings" class="text-sm text-muted">
                                            <span
                                                class="inline-block w-full max-w-48 rounded-md border border-default px-3 py-1"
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
                                            class="w-full max-w-48"
                                            size="sm"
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
                                            size="sm"
                                            class="w-full max-w-48"
                                            @update:model-value="update(mode, field, $event)"
                                        />
                                        <p
                                            v-if="!preview && settings && !validField(field, settings[mode][field.cli])"
                                            class="text-xs text-error"
                                        >
                                            {{ field.min / field.scale }} – {{ field.max / field.scale }}
                                        </p>
                                        <p v-if="field.split" class="text-xs text-muted mt-1">
                                            {{ $t(`${field.label}_${mode}`) }}
                                        </p>
                                        <p v-if="!preview && settings && field.pitch" class="text-xs mt-1">
                                            → {{ pidToPitchDeg(settings[mode][field.cli]) }}°
                                            <span v-if="isDescentPitch(settings[mode][field.cli])" class="text-error">
                                                {{ $t("rescueTuningPitchDescentWarning") }}
                                            </span>
                                        </p>
                                    </div>
                                </div>
                            </template>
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
    </BaseTab>
</template>

<script setup lang="ts">
import { computed } from "vue";
import BaseTab from "./BaseTab.vue";
import AutopilotRescueTab from "./AutopilotRescueTab.vue";
import UiBox from "../elements/UiBox.vue";
import { useY3Rescue } from "@/composables/useY3Rescue";
import { pidToPitchDeg, isDescentPitch } from "@/js/rescueMapping";
import { rescueSections, validField } from "@/js/y3Rescue";
import { y3Preview, y3Loading, y3LoadError } from "../../../locales/en/messages.json";

const { autopilot, settings, online, readable, busy, dirty, valid, message, refresh, save } = useY3Rescue();
const preview = computed(() => !online.value || !readable.value);
const sections = computed(() => rescueSections(preview.value || !!settings.value?.mag));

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
