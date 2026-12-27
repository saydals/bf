import { describe, it, expect } from "vitest";
import {
    RESCUE_PROFILE_INDEX,
    RESCUE_DEFAULTS,
    readRescueParams,
    applyRescueParams,
    pidToPitchDeg,
    pitchDegToPid,
    isDescentPitch,
} from "../../src/js/rescueMapping";

describe("rescueMapping", () => {
    it("uses 0-based Profile 3 index", () => {
        expect(RESCUE_PROFILE_INDEX).toBe(2);
    });

    it("converts pitch PID to degrees like firmware", () => {
        expect(pidToPitchDeg(100)).toBe(0);
        expect(pidToPitchDeg(0)).toBe(60);
        expect(pidToPitchDeg(250)).toBe(-75);
        expect(pidToPitchDeg(300)).toBe(-75);
        expect(pitchDegToPid(0)).toBe(100);
        expect(pitchDegToPid(-30)).toBe(130);
    });

    it("flags only values below the level-flight pitch of 100 as descent pitch", () => {
        expect(isDescentPitch(0)).toBe(true);
        expect(isDescentPitch(99)).toBe(true);
        expect(isDescentPitch(100)).toBe(false);
        expect(isDescentPitch(101)).toBe(false);
        expect(isDescentPitch(250)).toBe(false);
        expect(isDescentPitch("90")).toBe(true);
        expect(isDescentPitch(undefined)).toBe(false);
    });

    it("round-trips defaults through apply/read", () => {
        const pids = [
            [0, 0, 0],
            [0, 0, 0],
            [0, 0, 0],
        ];
        const advanced = {};
        applyRescueParams(pids, advanced, { ...RESCUE_DEFAULTS });
        const readBack = readRescueParams(pids, advanced);
        expect(readBack).toMatchObject(RESCUE_DEFAULTS);
    });

    it("applies firmware scaling to F and d_min slots", () => {
        const pids = [
            [0, 0, 0],
            [0, 0, 0],
            [0, 0, 0],
        ];
        const advanced = {};
        applyRescueParams(pids, advanced, {
            ...RESCUE_DEFAULTS,
            bankGain: 30,
            bankPitchGain: 30,
            shuttleDistance: 80,
            shuttleCount: 1,
            altHoldGain: 25,
            landingSpeed: 4,
            headingYawGain: 30,
            landingAlt: 2,
        });
        expect(pids[0][0]).toBe(30);
        expect(pids[0][1]).toBe(30);
        expect(advanced.feedforwardRoll).toBe(80);
        expect(advanced.dMaxRoll).toBe(1);
        expect(advanced.feedforwardPitch).toBe(25);
        expect(advanced.dMaxPitch).toBe(4);
        expect(advanced.feedforwardYaw).toBe(30);
        expect(advanced.dMaxYaw).toBe(2);
    });

    it("reads scaled values back from raw slots", () => {
        const pids = [
            [30, 30, 30],
            [100, 100, 100],
            [15, 15, 30],
        ];
        const advanced = {
            feedforwardRoll: 80,
            dMaxRoll: 1,
            feedforwardPitch: 25,
            dMaxPitch: 4,
            feedforwardYaw: 30,
            dMaxYaw: 2,
        };
        const params = readRescueParams(pids, advanced);
        expect(params.bankGain).toBe(30);
        expect(params.shuttleDistance).toBe(80);
        expect(params.altHoldGain).toBe(25);
        expect(params.headingYawGain).toBe(30);
        expect(params.descentAlt).toBe(30);
        expect(params.landingAlt).toBe(2);
    });
});
