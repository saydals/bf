<template>
    <div
        v-if="isY3Vtol"
        class="pointer-events-none absolute inset-x-0 top-[0.85rem] z-20 flex justify-center px-4 max-[1055px]:top-[0.55rem]"
    >
        <div
            class="pointer-events-auto inline-flex items-center gap-1 rounded-lg border border-default bg-default/95 p-1 shadow-sm backdrop-blur-sm"
            role="group"
            :aria-label="`${$t('y3ModeAirplane')} / ${$t('y3ModeTricopter')}`"
        >
            <UButton
                label="비행기"
                icon="i-lucide-plane"
                size="md"
                :variant="isAirplane ? 'solid' : 'ghost'"
                color="neutral"
                :disabled="switching"
                :aria-pressed="isAirplane"
                :class="
                    isAirplane
                        ? '!bg-pink-500 !text-white !border-pink-600 hover:!bg-pink-600 shadow-sm font-semibold px-3.5 text-sm max-[1055px]:px-2 max-[1055px]:py-1 max-[1055px]:text-xs'
                        : 'font-medium px-3.5 text-sm max-[1055px]:px-2 max-[1055px]:py-1 max-[1055px]:text-xs'
                "
                @click="selectAirplaneMode"
            />
            <UButton
                label="트리콥터"
                icon="i-lucide-fan"
                size="md"
                :variant="isTricopter ? 'solid' : 'ghost'"
                color="neutral"
                :disabled="switching"
                :aria-pressed="isTricopter"
                :class="
                    isTricopter
                        ? '!bg-pink-500 !text-white !border-pink-600 hover:!bg-pink-600 shadow-sm font-semibold px-3.5 text-sm max-[1055px]:px-2 max-[1055px]:py-1 max-[1055px]:text-xs'
                        : 'font-medium px-3.5 text-sm max-[1055px]:px-2 max-[1055px]:py-1 max-[1055px]:text-xs'
                "
                @click="selectTricopterMode"
            />
        </div>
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
