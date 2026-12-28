import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/tabs/AutopilotRescueTab.vue", "utf8");
const groups = source.slice(source.indexOf("const gpsGroups ="), source.indexOf("function setGpsParam"));
const cli = source.slice(source.indexOf("const CLI_GPS_FIELDS ="), source.indexOf("const MSP_GPS_KEYS ="));

describe("autopilot Rescue controls", () => {
    it("exposes only GPS settings consumed by autopilot flight control and arming", () => {
        const keys = [...groups.matchAll(/(?:num\("|key: ")(\w+)"/g)].map((match) => match[1]);
        expect(keys.sort()).toEqual(
            [
                "minSats",
                "allowArmingWithoutFix",
                "useMag",
                "useTakeoffPath",
                "altitudeMode",
                "initialClimbM",
                "returnAltitudeM",
                "groundSpeed",
                "descentDistanceM",
                "angle",
                "bankLimit",
                "descentBank",
                "throttleMin",
                "throttleHover",
                "throttleMax",
                "yawP",
                "pitchCutoff",
                "disarmThreshold",
            ].sort(),
        );
    });

    it("does not read or write unused CLI settings", () => {
        expect([...cli.matchAll(/name: "([^"]+)"/g)].map((match) => match[1])).toEqual([
            "gps_rescue_use_mag",
            "gps_rescue_use_takeoff_path",
            "gps_rescue_pitch_cutoff",
            "gps_rescue_disarm_threshold",
        ]);
    });

    it("keeps the Profile 3 landing altitude and the compact two-column layout", () => {
        expect(source).toContain('v-model="params.landingAlt"');
        expect(source).toContain("grid-cols-1 xl:grid-cols-2");
    });
});
