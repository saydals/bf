import { describe, expect, it } from "vitest";
import { parseMmixOutput, parseResourceOutput } from "@/composables/useCliPassthrough";

describe("useCliPassthrough parsers", () => {
    it("parses mmix CLI output lines", () => {
        const sample = [
            "mmix",
            "mmix 0 1.000 0.000 0.000 0.500",
            "mmix 1 1.000 0.000 0.000 -0.500",
            "mmix 2 0.500 0.000 -1.000 0.000",
            "# ",
        ].join("\r\n");

        expect(parseMmixOutput(sample)).toEqual([
            { index: 0, throttle: 1, roll: 0, pitch: 0, yaw: 0.5 },
            { index: 1, throttle: 1, roll: 0, pitch: 0, yaw: -0.5 },
            { index: 2, throttle: 0.5, roll: 0, pitch: -1, yaw: 0 },
        ]);
    });

    it("parses resource CLI output lines for MOTOR and SERVO", () => {
        const sample = [
            "resource MOTOR 1 B00",
            "resource MOTOR 2 B01",
            "resource MOTOR 3 A02",
            "resource MOTOR 4 NONE",
            "resource SERVO 1 B06",
            "resource SERVO 2 B07",
            "resource SERVO 5 NONE",
            "resource BEEPER 1 C13",
            "# ",
        ].join("\r\n");

        expect(parseResourceOutput(sample)).toEqual({
            motorResources: { 1: "B00", 2: "B01", 3: "A02", 4: "NONE" },
            servoResources: { 1: "B06", 2: "B07", 5: "NONE" },
        });
    });
});
