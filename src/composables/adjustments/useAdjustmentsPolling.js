import { reactive, onUnmounted } from "vue";
import MSP from "../../js/msp";
import MSPCodes from "../../js/msp/MSPCodes";
import { useFlightControllerStore } from "@/stores/fc";
import { AUTO_CHANNEL } from "./useAdjustmentsData";

const AUTO_DETECT_DELTA_US = 100;

export function useAdjustmentsPolling(adjustments = null) {
    const fcStore = useFlightControllerStore();
    const rcChannelData = reactive({});

    let rcDataInterval = null;
    let autoBaseline = null;

    const detectAutoChannels = () => {
        if (!adjustments) {
            return;
        }

        const waiting = adjustments.filter(
            (a) => a.enabled && (a.auxChannelIndex === AUTO_CHANNEL || a.auxSwitchChannelIndex === AUTO_CHANNEL),
        );

        if (waiting.length === 0) {
            autoBaseline = null;
            return;
        }

        const auxCount = Math.max(0, fcStore.rc.active_channels - 4);
        const current = [];
        for (let i = 0; i < auxCount; i++) {
            current.push(fcStore.rc.channels[i + 4]);
        }

        if (!autoBaseline || autoBaseline.length !== current.length) {
            autoBaseline = current;
            return;
        }

        let detectedChannel = null;
        let maxDelta = AUTO_DETECT_DELTA_US;
        for (let i = 0; i < current.length; i++) {
            const delta = Math.abs(current[i] - autoBaseline[i]);
            if (delta > maxDelta) {
                detectedChannel = i;
                maxDelta = delta;
            }
        }

        if (detectedChannel !== null) {
            waiting.forEach((adj) => {
                if (adj.auxChannelIndex === AUTO_CHANNEL) {
                    adj.auxChannelIndex = detectedChannel;
                }
                if (adj.auxSwitchChannelIndex === AUTO_CHANNEL) {
                    adj.auxSwitchChannelIndex = detectedChannel;
                }
            });
            autoBaseline = null;
        }
    };

    const updateRcData = () => {
        const auxCount = fcStore.rc.active_channels - 4;
        for (let auxChannelIndex = 0; auxChannelIndex < auxCount; auxChannelIndex++) {
            rcChannelData[auxChannelIndex] = fcStore.rc.channels[auxChannelIndex + 4];
        }
        detectAutoChannels();
    };

    const startRcDataPolling = () => {
        if (rcDataInterval) {
            updateRcData();
            return;
        }
        updateRcData();
        rcDataInterval = setInterval(() => {
            MSP.send_message(MSPCodes.MSP_RC, false, false, updateRcData);
        }, 50);
    };

    const stopRcDataPolling = () => {
        if (rcDataInterval) {
            clearInterval(rcDataInterval);
            rcDataInterval = null;
        }
        autoBaseline = null;
    };

    onUnmounted(() => {
        stopRcDataPolling();
    });

    return { rcChannelData, startRcDataPolling, stopRcDataPolling, detectAutoChannels };
}
