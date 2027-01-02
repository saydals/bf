import { ref, reactive, computed } from "vue";
import MSP from "../../js/msp";
import MSPCodes from "../../js/msp/MSPCodes";
import CONFIGURATOR, { API_VERSION_1_46, API_VERSION_1_48 } from "../../js/data_storage";
import { useFlightControllerStore } from "@/stores/fc";

export const CHANNEL_MIN = 900;
export const CHANNEL_MAX = 2100;
export const CHANNEL_STEP = 25;
export const AUTO_CHANNEL = -1;
export const VALUE_MIN = 0;
export const VALUE_MAX = 2000;
export const PIP_VALUES = [900, 1000, 1200, 1500, 1800, 2000, 2100];

// Wire u8 values whose firmware dispatch entry is ADJUSTMENT_MODE_SELECT
// (i.e. no center/scale).
//
// IMPORTANT: these indices are NOT positions in the adjustmentFunction_e enum.
// Firmware looks up the configured u8 via:
//   defaultAdjustmentConfigs[adjustmentConfig - 1]   (rc_adjustments.c)
// and that table was never extended to include the per-axis RC rates / expo
// (enum values 25-28: ROLL_RC_RATE, PITCH_RC_RATE, ROLL_RC_EXPO, PITCH_RC_EXPO),
// so dispatch table indices shift up by 4 from enum value 25 onward. The
// configurator's adjustmentsFunctionN locale labels reflect the dispatch
// behaviour, not the enum, which is what users actually experience on hardware.
//
// What this set means in terms of what the FC actually fires for each u8:
//   12: RATE_PROFILE
//   24: HORIZON_STRENGTH
//   25: PID_AUDIO
//   29: OSD_PROFILE
//   30: LED_PROFILE
//   31: PID_PROFILE
//   33: BATTERY_PROFILE
// Note: wire 3 (Level Roll Trim) and wire 32 (Level Pitch Trim) support BOTH step (0.5°) and absolute (knob ±30°).
export const SELECT_MODE_FUNCTIONS = new Set([12, 24, 25, 29, 30, 31, 33]);
export const LEVEL_TRIM_FUNCTIONS = new Set([3, 32]);
const LEVEL_TRIM_CENTER = 300;
const LEVEL_TRIM_SCALE = 300;

const FUNCTION_VALUE_LIMITS = {
    1: { min: 0, max: 255 }, // RC Rate
    2: { min: 0, max: 100 }, // RC Expo
    3: { min: 0, max: 600 }, // Level Roll Trim (0..600 -> -30.0..+30.0 deg)
    4: { min: 0, max: 255 }, // Pitch & Roll Rate
    5: { min: 0, max: 255 }, // Yaw Rate
    6: { min: 0, max: 250 }, // Pitch & Roll P
    7: { min: 0, max: 250 }, // Pitch & Roll I
    8: { min: 0, max: 250 }, // Pitch & Roll D
    9: { min: 0, max: 250 }, // Yaw P
    10: { min: 0, max: 250 }, // Yaw I
    11: { min: 0, max: 250 }, // Yaw D
    13: { min: 0, max: 255 }, // Pitch Rate
    14: { min: 0, max: 255 }, // Roll Rate
    15: { min: 0, max: 250 }, // Pitch P
    16: { min: 0, max: 250 }, // Pitch I
    17: { min: 0, max: 250 }, // Pitch D
    18: { min: 0, max: 250 }, // Roll P
    19: { min: 0, max: 250 }, // Roll I
    20: { min: 0, max: 250 }, // Roll D
    21: { min: 0, max: 255 }, // RC Rate Yaw
    22: { min: 0, max: 250 }, // Pitch & Roll F
    23: { min: 0, max: 100 }, // Feedforward Transition
    26: { min: 0, max: 250 }, // Pitch F
    27: { min: 0, max: 250 }, // Roll F
    28: { min: 0, max: 250 }, // Yaw F
    32: { min: 0, max: 600 }, // Level Pitch Trim (0..600 -> -30.0..+30.0 deg)
};

export function getFunctionValueBounds(adjustmentFunction, currentMax = 0) {
    const base = FUNCTION_VALUE_LIMITS[adjustmentFunction] || { min: 0, max: 250 };
    const max = Math.min(VALUE_MAX, Math.max(base.max, currentMax));
    return { min: base.min, max };
}

export function getAdjustmentMode(adjustmentFunction, adjustmentCenter) {
    if (SELECT_MODE_FUNCTIONS.has(adjustmentFunction)) {
        return "selection";
    }
    return adjustmentCenter > 0 ? "absolute" : "step";
}

export function snapToChannelStep(value) {
    const clamped = Math.max(CHANNEL_MIN, Math.min(CHANNEL_MAX, Number(value) || CHANNEL_MIN));
    return Math.round((clamped - CHANNEL_MIN) / CHANNEL_STEP) * CHANNEL_STEP + CHANNEL_MIN;
}

export function centerScaleToMinMax(center, scale) {
    const c = Math.max(VALUE_MIN, Math.min(VALUE_MAX, Number(center) || 0));
    const s = Math.max(0, Math.min(VALUE_MAX, Number(scale) || 0));
    return {
        min: Math.max(VALUE_MIN, c - s),
        max: Math.min(VALUE_MAX, c + s),
    };
}

export function minMaxToCenterScale(minVal, maxVal) {
    const lo = Math.max(VALUE_MIN, Math.min(VALUE_MAX, Math.round(Number(minVal) || 0)));
    const hi = Math.max(lo, Math.min(VALUE_MAX, Math.round(Number(maxVal) || 0)));
    const center = Math.max(1, Math.round((lo + hi) / 2));
    const scale = Math.round((hi - lo) / 2);
    return { center, scale };
}

export function isChannelInRange(channelPos, range) {
    if (channelPos === undefined || channelPos === null || Number.isNaN(channelPos)) {
        return false;
    }
    return channelPos >= range.start && channelPos <= range.end;
}

export function calcAdjustmentPreview(adjustment, enaChannelPos, viaChannelPos) {
    if (!adjustment.enabled || !isChannelInRange(enaChannelPos, adjustment.range)) {
        return { active: false, value: null, label: "-" };
    }

    if (viaChannelPos === undefined || viaChannelPos === null || Number.isNaN(viaChannelPos)) {
        return { active: true, value: null, label: "-" };
    }

    if (adjustment.mode === "absolute") {
        const { min, max } = centerScaleToMinMax(adjustment.adjustmentCenter, adjustment.adjustmentScale);
        const clampedVia = Math.max(1000, Math.min(2000, viaChannelPos));
        const raw = adjustment.adjustmentCenter + ((clampedVia - 1500) / 500) * adjustment.adjustmentScale;
        const value = Math.max(min, Math.min(max, Math.round(raw)));
        if (LEVEL_TRIM_FUNCTIONS.has(adjustment.adjustmentFunction)) {
            const deg = (value - LEVEL_TRIM_CENTER) / 10;
            const sign = deg > 0 ? "+" : "";
            return { active: true, value, label: `${sign}${deg.toFixed(1)}°` };
        }
        return { active: true, value, label: String(value) };
    }

    if (adjustment.mode === "step") {
        if (viaChannelPos < 1300) {
            return { active: true, value: null, label: "−" };
        }
        if (viaChannelPos > 1700) {
            return { active: true, value: null, label: "+" };
        }
        return { active: true, value: null, label: "0" };
    }

    return { active: true, value: null, label: `${viaChannelPos}µs` };
}

export function useAdjustmentsData(adjustments, t) {
    const fcStore = useFlightControllerStore();

    const auxChannelCount = ref(0);
    const pipValues = PIP_VALUES;

    const auxChannelOptions = computed(() => {
        const options = [{ value: AUTO_CHANNEL, label: t("auxiliaryAutoChannelSelect") }];
        for (let i = 0; i < auxChannelCount.value; i++) {
            options.push({ value: i, label: `AUX ${i + 1}` });
        }
        return options;
    });

    const supportsAbsolute = computed(() => fcStore.adjustmentRanges[0]?.adjustmentCenter !== undefined);

    const adjustmentFunctionCount = computed(() => {
        return fcStore.isApiVersionSupported(API_VERSION_1_48) ? 34 : 33;
    });

    const functionOptions = computed(() => {
        const options = [];
        for (let i = 0; i < adjustmentFunctionCount.value; i++) {
            options.push({
                value: i,
                label: t(`adjustmentsFunction${i}`),
            });
        }
        return options;
    });

    const sortedFunctions = computed(() => {
        const opts = [...functionOptions.value];
        const first = opts[0];
        const rest = opts.slice(1).sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
        return [first, ...rest];
    });

    const channelPercent = (value) => {
        if (value === undefined || value === null || Number.isNaN(value)) {
            return 50;
        }
        const clamped = Math.max(CHANNEL_MIN, Math.min(CHANNEL_MAX, value));
        return ((clamped - CHANNEL_MIN) / (CHANNEL_MAX - CHANNEL_MIN)) * 100;
    };

    const valuePercent = (value, min, max) => {
        if (value === undefined || value === null || Number.isNaN(value) || max <= min) {
            return 50;
        }
        const clamped = Math.max(min, Math.min(max, value));
        return ((clamped - min) / (max - min)) * 100;
    };

    const ensureNonEmptyRange = (adjustment) => {
        if (adjustment.range.start === adjustment.range.end) {
            adjustment.range.start = 1300;
            adjustment.range.end = 1700;
        }
    };

    const onEnableChange = (adjustment) => {
        if (adjustment.enabled) {
            ensureNonEmptyRange(adjustment);
        } else {
            adjustment.range.start = 900;
            adjustment.range.end = 900;
        }
    };

    const onModeChange = (adjustment, newMode) => {
        if (newMode === "off") {
            adjustment.enabled = false;
            adjustment.range.start = 900;
            adjustment.range.end = 900;
            return;
        }

        adjustment.enabled = true;
        ensureNonEmptyRange(adjustment);

        if (newMode === "step" || newMode === "selection") {
            adjustment.adjustmentCenter = 0;
            adjustment.adjustmentScale = 0;
        } else if (newMode === "absolute") {
            if (adjustment.adjustmentCenter <= 0) {
                if (LEVEL_TRIM_FUNCTIONS.has(adjustment.adjustmentFunction)) {
                    adjustment.adjustmentCenter = LEVEL_TRIM_CENTER;
                    adjustment.adjustmentScale = LEVEL_TRIM_SCALE;
                } else {
                    adjustment.adjustmentCenter = 50;
                    adjustment.adjustmentScale = 25;
                }
            }
        }
    };

    const onFunctionChange = (adjustment) => {
        if (SELECT_MODE_FUNCTIONS.has(adjustment.adjustmentFunction)) {
            adjustment.adjustmentCenter = 0;
            adjustment.adjustmentScale = 0;
        } else if (
            LEVEL_TRIM_FUNCTIONS.has(adjustment.adjustmentFunction) &&
            adjustment.adjustmentCenter > 0 &&
            adjustment.adjustmentCenter === 50 &&
            adjustment.adjustmentScale === 25
        ) {
            adjustment.adjustmentCenter = LEVEL_TRIM_CENTER;
            adjustment.adjustmentScale = LEVEL_TRIM_SCALE;
        }
    };

    const setChannelRange = (adjustment, startVal, endVal) => {
        const snappedStart = snapToChannelStep(startVal);
        const snappedEnd = snapToChannelStep(endVal);
        adjustment.range.start = Math.min(snappedStart, snappedEnd);
        adjustment.range.end = Math.max(snappedStart, snappedEnd);
    };

    const autoSetRangeAroundChannel = (adjustment, channelPos) => {
        if (!adjustment.enabled || channelPos === undefined || channelPos === null || Number.isNaN(channelPos)) {
            return;
        }
        let start = snapToChannelStep(channelPos - 50);
        let end = snapToChannelStep(channelPos + 50);
        if (start === end) {
            if (start > CHANNEL_MIN) {
                start = start - CHANNEL_STEP;
            } else {
                end = end + CHANNEL_STEP;
            }
        }
        adjustment.range.start = start;
        adjustment.range.end = end;
    };

    const setValueMinMax = (adjustment, minVal, maxVal) => {
        const { center, scale } = minMaxToCenterScale(minVal, maxVal);
        adjustment.adjustmentCenter = center;
        adjustment.adjustmentScale = scale;
    };

    const sendMsp = (code, payload = false) =>
        new Promise((resolve) => {
            MSP.send_message(code, payload, false, resolve);
        });

    const loadMSPData = async () => {
        await sendMsp(MSPCodes.MSP_BOXNAMES);
        // Older 1.46 firmware ignores this requested record width and returns 6-byte slots.
        const request = fcStore.config.apiVersion === API_VERSION_1_46 ? [10] : false;
        const reply = await sendMsp(MSPCodes.MSP_ADJUSTMENT_RANGES, request);
        if (!CONFIGURATOR.virtualMode && (!reply || reply.crcError || reply.unsupported)) {
            fcStore.adjustmentRanges = [];
        }
        await sendMsp(MSPCodes.MSP_BOXIDS);
        await sendMsp(MSPCodes.MSP_RC);
    };

    const initializeAdjustments = () => {
        auxChannelCount.value = Math.max(0, fcStore.rc.active_channels - 4);

        adjustments.splice(0, adjustments.length);

        fcStore.adjustmentRanges.forEach((range) => {
            const isEnabled = range.range?.start !== range.range?.end;
            const adj = reactive({
                slotIndex: range.slotIndex ?? 0,
                auxChannelIndex: range.auxChannelIndex ?? 0,
                range: {
                    start: range.range?.start ?? 900,
                    end: range.range?.end ?? 900,
                },
                adjustmentFunction: range.adjustmentFunction ?? 0,
                auxSwitchChannelIndex: range.auxSwitchChannelIndex ?? 0,
                adjustmentCenter: range.adjustmentCenter ?? 0,
                adjustmentScale: range.adjustmentScale ?? 0,
                enabled: isEnabled,
                get mode() {
                    return getAdjustmentMode(this.adjustmentFunction, this.adjustmentCenter);
                },
                get uiMode() {
                    return this.enabled ? this.mode : "off";
                },
                get isSelectionOnly() {
                    return SELECT_MODE_FUNCTIONS.has(this.adjustmentFunction);
                },
                get rangeArray() {
                    return [this.range.start, this.range.end];
                },
                set rangeArray([start, end]) {
                    this.range.start = start;
                    this.range.end = end;
                },
                get valueMin() {
                    return centerScaleToMinMax(this.adjustmentCenter, this.adjustmentScale).min;
                },
                get valueMax() {
                    return centerScaleToMinMax(this.adjustmentCenter, this.adjustmentScale).max;
                },
                get valueBounds() {
                    return getFunctionValueBounds(this.adjustmentFunction, this.valueMax);
                },
                get valueRangeArray() {
                    return [this.valueMin, this.valueMax];
                },
                set valueRangeArray([minVal, maxVal]) {
                    const { center, scale } = minMaxToCenterScale(minVal, maxVal);
                    this.adjustmentCenter = center;
                    this.adjustmentScale = scale;
                },
            });
            adjustments.push(adj);
        });
    };

    return {
        supportsAbsolute,
        auxChannelCount,
        auxChannelOptions,
        sortedFunctions,
        pipValues,
        channelPercent,
        valuePercent,
        onEnableChange,
        onModeChange,
        onFunctionChange,
        setChannelRange,
        autoSetRangeAroundChannel,
        setValueMinMax,
        loadMSPData,
        initializeAdjustments,
    };
}
