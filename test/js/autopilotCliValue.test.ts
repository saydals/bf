import { describe, expect, it } from "vitest";
import { parseAutopilotCliValue } from "../../src/js/autopilotCliValue";

describe("autopilot CLI settings", () => {
    it.each(["ON", "OFF"])("reads takeoff path %s independently of the default", (state) => {
        const name = "gps_rescue_use_takeoff_path";
        expect(
            parseAutopilotCliValue([`${name} = ${state}`, "Allowed values: OFF, ON", "Default value: ON"], name),
        ).toBe(state === "ON" ? 1 : 0);
        expect(parseAutopilotCliValue(["###ERROR: INVALID NAME###"], name)).toBeNull();
    });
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
