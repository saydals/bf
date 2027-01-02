import MSP from "../../js/msp";
import CONFIGURATOR from "../../js/data_storage";
import MSPCodes from "../../js/msp/MSPCodes";
import { mspHelper } from "../../js/msp/MSPHelper";
import { gui_log } from "../../js/gui_log";
import { useFlightControllerStore } from "@/stores/fc";

export function useAdjustmentsSave(adjustments, storeOriginals, t) {
    const fcStore = useFlightControllerStore();

    const saveAdjustments = () => {
        const requiredAdjustmentRangeCount = fcStore.adjustmentRanges.length;

        const failed = () => gui_log(t("dumpAllNotSavedWarning"));
        const extended = fcStore.adjustmentRanges[0]?.adjustmentCenter !== undefined;
        if (!requiredAdjustmentRangeCount || (!extended && adjustments.some((a) => a.enabled && a.adjustmentCenter))) {
            failed();
            return;
        }
        const ranges = [];

        adjustments.forEach((adjustment) => {
            if (adjustment.enabled) {
                ranges.push({
                    slotIndex: adjustment.slotIndex ?? 0,
                    auxChannelIndex: Math.max(0, Number(adjustment.auxChannelIndex) || 0),
                    range: {
                        start: adjustment.range.start,
                        end: adjustment.range.end,
                    },
                    adjustmentFunction: adjustment.adjustmentFunction,
                    auxSwitchChannelIndex: Math.max(0, Number(adjustment.auxSwitchChannelIndex) || 0),
                    adjustmentCenter: adjustment.adjustmentCenter || 0,
                    adjustmentScale: adjustment.adjustmentScale || 0,
                });
            } else {
                ranges.push({
                    slotIndex: 0,
                    auxChannelIndex: 0,
                    range: {
                        start: 900,
                        end: 900,
                    },
                    adjustmentFunction: 0,
                    auxSwitchChannelIndex: 0,
                    adjustmentCenter: 0,
                    adjustmentScale: 0,
                });
            }
        });

        for (let i = ranges.length; i < requiredAdjustmentRangeCount; i++) {
            ranges.push({
                slotIndex: 0,
                auxChannelIndex: 0,
                range: {
                    start: 900,
                    end: 900,
                },
                adjustmentFunction: 0,
                auxSwitchChannelIndex: 0,
                adjustmentCenter: 0,
                adjustmentScale: 0,
            });
        }

        if (!extended) {
            for (const range of ranges) {
                delete range.adjustmentCenter;
                delete range.adjustmentScale;
            }
        }
        if (CONFIGURATOR.virtualMode) {
            fcStore.adjustmentRanges = ranges;
            storeOriginals();
            return;
        }
        mspHelper.sendAdjustmentRanges(
            () => {
                MSP.send_message(MSPCodes.MSP_EEPROM_WRITE, false, false, (reply) => {
                    if (!reply || reply.crcError || reply.unsupported) {
                        failed();
                        return;
                    }
                    fcStore.adjustmentRanges = ranges;
                    storeOriginals();
                    gui_log(t("adjustmentsEepromSaved"));
                });
            },
            failed,
            ranges,
        );
    };

    return { saveAdjustments };
}
