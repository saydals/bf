<template>
    <div
        v-if="isY3Vtol"
        class="sticky top-0 z-30 flex items-center justify-center gap-2 border-b border-default bg-default/90 px-4 py-2 backdrop-blur-sm"
    >
        <UButton
            :label="$t('y3ModeAirplane')"
            icon="i-lucide-plane"
            size="sm"
            :variant="isAirplane ? 'solid' : 'outline'"
            color="neutral"
            :disabled="switching"
            :aria-pressed="isAirplane"
            :class="
                isAirplane
                    ? '!bg-pink-500 !text-white !border-pink-600 hover:!bg-pink-600 shadow-sm font-semibold'
                    : 'font-medium'
            "
            @click="selectAirplaneMode"
        />
        <UButton
            :label="$t('y3ModeTricopter')"
            icon="i-lucide-fan"
            size="sm"
            :variant="isTricopter ? 'solid' : 'outline'"
            color="neutral"
            :disabled="switching"
            :aria-pressed="isTricopter"
            :class="
                isTricopter
                    ? '!bg-pink-500 !text-white !border-pink-600 hover:!bg-pink-600 shadow-sm font-semibold'
                    : 'font-medium'
            "
            @click="selectTricopterMode"
        />
    </div>
</template>

<script setup>
import { watch } from "vue";
import { useY3ModeSwitch } from "@/composables/useY3ModeSwitch";

const {
    isY3Vtol,
    isAirplane,
    isTricopter,
    switching,
    selectAirplaneMode,
    selectTricopterMode,
    syncExternalProfileSwitch,
    resetSyncedMode,
} = useY3ModeSwitch();

watch(
    [isY3Vtol, isTricopter],
    ([y3, tricopter], [prevY3, prevTricopter]) => {
        if (!y3) {
            resetSyncedMode(null);
            return;
        }
        if (!prevY3) {
            resetSyncedMode(tricopter);
            return;
        }
        if (tricopter !== prevTricopter) {
            syncExternalProfileSwitch(tricopter);
        }
    },
    { immediate: true },
);
</script>
