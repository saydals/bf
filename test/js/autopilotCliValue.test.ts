import { describe, expect, it } from "vitest";
import { parseAutopilotCliValue } from "../../src/js/autopilotCliValue";

describe("autopilot CLI settings", () => {
    it("does not interpret allowed ON/OFF choices as the current value", () => {
        expect(
            parseAutopilotCliValue(["gps_rescue_use_mag = OFF", "Allowed values: OFF, ON"], "gps_rescue_use_mag"),
        ).toBe(0);
    });
    it("recognizes a missing optional compass setting", () => {
        expect(parseAutopilotCliValue(["###ERROR: INVALID NAME###"], "gps_rescue_use_mag")).toBeNull();
    });
    it("reads the requested numeric assignment", () => {
        expect(
            parseAutopilotCliValue(
                ["gps_rescue_pitch_cutoff = 75", "Allowed range: 10 - 255"],
                "gps_rescue_pitch_cutoff",
            ),
        ).toBe(75);
    });
});
