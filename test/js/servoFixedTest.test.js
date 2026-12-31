import { describe, expect, it } from "vitest";
import {
    SERVO_FIXED_POSITIONS,
    nextFixedServoTest,
    applyFixedServoTestToggle,
    resolveServoLiveConfig,
} from "../../src/js/servoFixedTest.js";

describe("servo fixed-output test (min/middle/max pin via live config)", () => {
    const config = { min: 1000, middle: 1500, max: 2000 };

    it("offers min, middle and max positions in order", () => {
        expect(SERVO_FIXED_POSITIONS.map(({ key }) => key)).toEqual(["min", "middle", "max"]);
    });

    it("pressing a position pins it, pressing another replaces it, pressing the same releases it", () => {
        expect(nextFixedServoTest(null, "min")).toBe("min");
        expect(nextFixedServoTest("min", "max")).toBe("max");
        expect(nextFixedServoTest("max", "middle")).toBe("middle");
        expect(nextFixedServoTest("middle", "middle")).toBeNull();
    });

    it("toggles only the pressed servo's entry", () => {
        const current = [null, "min", null];
        expect(applyFixedServoTestToggle(current, 1, "max")).toEqual([null, "max", null]);
        expect(applyFixedServoTestToggle(current, 1, "min")).toEqual([null, null, null]);
        expect(applyFixedServoTestToggle(current, 2, "middle")).toEqual([null, "min", "middle"]);
        // input list is not mutated
        expect(current).toEqual([null, "min", null]);
    });

    it("collapses min/middle/max to the pinned value so the FC clamp fixes the output", () => {
        expect(resolveServoLiveConfig(config, "min")).toEqual({ min: 1000, middle: 1000, max: 1000 });
        expect(resolveServoLiveConfig(config, "middle")).toEqual({ min: 1500, middle: 1500, max: 1500 });
        expect(resolveServoLiveConfig(config, "max")).toEqual({ min: 2000, middle: 2000, max: 2000 });
    });

    it("sends the real config unchanged when no test is active (release)", () => {
        expect(resolveServoLiveConfig(config, null)).toEqual(config);
        expect(resolveServoLiveConfig(config, undefined)).toEqual(config);
    });
});
