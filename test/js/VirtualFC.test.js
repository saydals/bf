import { describe, it, expect, beforeEach } from "vitest";
import VirtualFC from "@/js/VirtualFC";
import FC from "@/js/fc";
import MSP from "@/js/msp";
import MSPCodes from "@/js/msp/MSPCodes";
import CONFIGURATOR from "@/js/data_storage";

describe("VirtualFC Y3 VTOL dual-profile behavior", () => {
    beforeEach(() => {
        CONFIGURATOR.virtualMode = true;
        CONFIGURATOR.virtualApiVersion = "1.46.0";
        VirtualFC.setVirtualConfig();
    });

    it("initializes with 6 PID profiles and starts in Airplane mode on PID Profile 1", () => {
        expect(FC.CONFIG.numProfiles).toBe(6);
        expect(FC.CONFIG.profile).toBe(0);
        expect(FC.MIXER_CONFIG.mixer).toBe(14); // MIXER_AIRPLANE
        expect(FC.MOTOR_CONFIG.motor_count).toBe(2);
        expect(FC.SERVO_RULES).toHaveLength(4);
        expect(FC.GPS_RESCUE.returnAltitudeM).toBe(50);
        expect(FC.GPS_RESCUE.groundSpeed).toBe(1500);
    });

    it("switches between Airplane (PID 1-3) and Tricopter (PID 4-6) via MSP_SELECT_SETTING", async () => {
        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [3]); // PID Profile 4
        expect(FC.CONFIG.profile).toBe(3);
        expect(FC.MIXER_CONFIG.mixer).toBe(1); // MIXER_TRI
        expect(FC.MOTOR_CONFIG.motor_count).toBe(3);
        expect(FC.SERVO_RULES).toHaveLength(2);
        expect(FC.SERVO_RULES[0]).toMatchObject({ targetChannel: 0, inputSource: 2, rate: 100 });
        expect(FC.SERVO_RULES[1]).toMatchObject({ targetChannel: 1, inputSource: 2, rate: -100 });
        expect(FC.GPS_RESCUE.returnAltitudeM).toBe(30);
        expect(FC.GPS_RESCUE.groundSpeed).toBe(750);

        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [1]); // PID Profile 2
        expect(FC.CONFIG.profile).toBe(1);
        expect(FC.MIXER_CONFIG.mixer).toBe(14); // MIXER_AIRPLANE
        expect(FC.MOTOR_CONFIG.motor_count).toBe(2);
        expect(FC.SERVO_RULES).toHaveLength(4);
        expect(FC.GPS_RESCUE.returnAltitudeM).toBe(50);

        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [5]); // PID Profile 6
        expect(FC.CONFIG.profile).toBe(5);
        expect(FC.MIXER_CONFIG.mixer).toBe(1); // MIXER_TRI
        expect(FC.MOTOR_CONFIG.motor_count).toBe(3);
    });

    it("handles rate profile selection without changing PID/VTOL profile", async () => {
        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [3]); // Tricopter
        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [128 | 2]); // Rate profile 3
        expect(FC.CONFIG.rateProfile).toBe(2);
        expect(FC.CONFIG.profile).toBe(3);
        expect(FC.MIXER_CONFIG.mixer).toBe(1);
    });

    it("persists per-profile PID and GPS Rescue edits independently", async () => {
        // Edit PID Profile 1 (Airplane)
        FC.PIDS[0][0] = 61;
        await MSP.promise(MSPCodes.MSP_SET_PID);
        FC.GPS_RESCUE.returnAltitudeM = 80;
        await MSP.promise(MSPCodes.MSP_SET_GPS_RESCUE);

        // Switch to PID Profile 4 (Tricopter) and edit
        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [3]);
        expect(FC.PIDS[0][0]).toBe(45);
        expect(FC.GPS_RESCUE.returnAltitudeM).toBe(30);
        FC.PIDS[0][0] = 72;
        await MSP.promise(MSPCodes.MSP_SET_PID);

        // Switch back to PID Profile 1 and verify Airplane edits survived
        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [0]);
        expect(FC.PIDS[0][0]).toBe(61);
        expect(FC.GPS_RESCUE.returnAltitudeM).toBe(80);

        // Switch back to PID Profile 4 and verify Tricopter edits survived
        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [3]);
        expect(FC.PIDS[0][0]).toBe(72);
        expect(FC.GPS_RESCUE.returnAltitudeM).toBe(30);
    });

    it("supports Autopilot virtual mode (API 1.50.0, 4 profiles, virtual CLI)", async () => {
        CONFIGURATOR.virtualApiVersion = "1.50.0";
        VirtualFC.setVirtualConfig();

        expect(FC.CONFIG.numProfiles).toBe(4);
        expect(FC.CONFIG.profile).toBe(0);
        expect(FC.MIXER_CONFIG.mixer).toBe(14); // MIXER_AIRPLANE
        expect(FC.MOTOR_CONFIG.motor_count).toBe(1);

        // Switching to Profile 3 loads Autopilot Rescue defaults without changing mixer
        await MSP.promise(MSPCodes.MSP_SELECT_SETTING, [2]);
        expect(FC.CONFIG.profile).toBe(2);
        expect(FC.MIXER_CONFIG.mixer).toBe(14);
        expect(FC.PIDS[0][0]).toBe(30); // bankGain default

        // Virtual CLI handles get/set for Autopilot CLI-only gps_rescue fields
        const readLines = await new Promise((resolve) =>
            MSP.send_cli_command("get gps_rescue_use_takeoff_path", (lines) => resolve(lines)),
        );
        expect(readLines).toEqual(["gps_rescue_use_takeoff_path = ON"]);

        await new Promise((resolve) =>
            MSP.send_cli_command("set gps_rescue_use_takeoff_path = OFF", (lines) => resolve(lines)),
        );
        const updatedLines = await new Promise((resolve) =>
            MSP.send_cli_command("get gps_rescue_use_takeoff_path", (lines) => resolve(lines)),
        );
        expect(updatedLines).toEqual(["gps_rescue_use_takeoff_path = OFF"]);
    });
});
