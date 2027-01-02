import Features from "./Features";
import { i18n } from "./localization";
import Beepers from "./Beepers";
import FC from "./fc";
import MSP from "./msp";
import MSPCodes from "./msp/MSPCodes";
import { mixerList } from "./model";
import { decodeRescue } from "./y3Rescue";
import { RESCUE_DEFAULTS, RESCUE_PROFILE_INDEX, applyRescueParams } from "./rescueMapping";
import CONFIGURATOR, { API_VERSION_1_47 } from "./data_storage";
import { OSD } from "../components/tabs/osd/osd";
import semver from "semver";
import { addArrayElement, addArrayElementAfter } from "./utils/array";
import { getDebugModes } from "./utils/debugModes";

// Matches /root/y3vtol firmware:
//   PID Profile 1, 2, 3 (0-based: 0, 1, 2) -> VTOL_PROFILE_AIRPLANE (0) : MIXER_AIRPLANE (14), 2 motors
//   PID Profile 4, 5, 6 (0-based: 3, 4, 5) -> VTOL_PROFILE_TRICOPTER (1): MIXER_TRI (1), 3 motors
// Matches /root/autopilot firmware (API 1.50.0):
//   4 PID profiles (fixed-wing Airplane, Profile 3 stores Rescue tuning parameters)
const Y3_PID_PROFILE_COUNT = 6;
const AUTOPILOT_PID_PROFILE_COUNT = 4;
const AUTOPILOT_API_VERSION = "1.50.0";
const VTOL_PROFILE_AIRPLANE = 0;
const VTOL_PROFILE_TRICOPTER = 1;
const MIXER_TRI = 1;
const MIXER_AIRPLANE = 14;

function vtolProfileFromPidProfile(pidProfileIndex) {
    return pidProfileIndex >= 3 ? VTOL_PROFILE_TRICOPTER : VTOL_PROFILE_AIRPLANE;
}

function getDefaultMotorCountForMixer(mixerMode) {
    if (mixerMode === MIXER_AIRPLANE) {
        return 2; // Y3 VTOL dual front tilt motors
    }
    if (mixerMode === MIXER_TRI) {
        return 3; // Y3 VTOL M1 front-right, M2 front-left, M3 rear tail
    }
    return mixerList[mixerMode - 1]?.motors ?? 4;
}

function createDefaultServoConfigs() {
    return Array.from({ length: 8 }, () => ({
        middle: 1500,
        min: 1000,
        max: 2000,
        indexOfChannelToForward: 255,
        rate: 100,
        reversedInputSources: 0,
    }));
}

// Matches y3vtol src/main/flight/servos.c servoMixerAirplane[] / servoMixerTri[]
function createDefaultServoRules(vtolProfile) {
    if (vtolProfile === VTOL_PROFILE_AIRPLANE) {
        return [
            { targetChannel: 2, inputSource: 0, rate: 100, speed: 0, min: 0, max: 100, box: 0 }, // S3 Roll
            { targetChannel: 3, inputSource: 1, rate: 100, speed: 0, min: 0, max: 100, box: 0 }, // S4 Pitch
            { targetChannel: 4, inputSource: 0, rate: 100, speed: 0, min: 0, max: 100, box: 0 }, // S5 Roll
            { targetChannel: 5, inputSource: 2, rate: 100, speed: 0, min: 0, max: 100, box: 0 }, // S6 Yaw
        ];
    }
    return [
        { targetChannel: 0, inputSource: 2, rate: 100, speed: 0, min: 0, max: 100, box: 0 }, // S1 Tilt Yaw
        { targetChannel: 1, inputSource: 2, rate: -100, speed: 0, min: 0, max: 100, box: 0 }, // S2 Tilt Yaw
    ];
}

// Matches y3vtol src/main/pg/gps_rescue.c pgResetFn_gpsRescueConfigs()
function createDefaultGpsRescue(vtolProfile) {
    const base = {
        angle: 45,
        returnAltitudeM: 30,
        descentDistanceM: 20,
        groundSpeed: 750,
        throttleMin: 1100,
        throttleMax: 1700,
        throttleHover: 1275,
        sanityChecks: 2,
        minSats: 8,
        ascendRate: 750,
        descendRate: 150,
        allowArmingWithoutFix: 0,
        altitudeMode: 0,
        minStartDistM: 15,
        initialClimbM: 10,
        descentBank: 15,
        bankLimit: 75,
        throttleP: 15,
        throttleI: 15,
        throttleD: 20,
        velP: 8,
        velI: 40,
        velD: 12,
        yawP: 20,
    };
    if (vtolProfile === VTOL_PROFILE_AIRPLANE) {
        return {
            ...base,
            returnAltitudeM: 50,
            groundSpeed: 1500,
            descentDistanceM: 100,
            throttleHover: 1350,
        };
    }
    return base;
}

function clonePids(pids) {
    return pids.map((pid) => pid.slice());
}

function cloneServoConfigs(configs) {
    return configs.map((c) => ({ ...c }));
}

function cloneServoRules(rules) {
    return rules.map((r) => ({ ...r }));
}

function createDefaultY3RescueSettings() {
    const fw = {
        gps_rescue_min_sats: 8,
        gps_rescue_allow_arming_without_fix: 0,
        gps_rescue_use_mag: 1,
        gps_rescue_alt_mode: 0,
        gps_rescue_initial_climb: 10,
        gps_rescue_return_alt: 50,
        gps_rescue_ground_speed: 1500,
        gps_rescue_max_angle: 45,
        gps_rescue_descent_dist: 100,
        gps_rescue_throttle_min: 1100,
        gps_rescue_throttle_hover: 1350,
        gps_rescue_throttle_max: 1700,
        gps_rescue_yaw_p: 20,
        gps_rescue_pitch_cutoff: 75,
        gps_rescue_disarm_threshold: 20,
        gps_rescue_bank_limit: 75,
        gps_rescue_descent_bank: 15,
        p_roll: RESCUE_DEFAULTS.bankGain,
        i_roll: RESCUE_DEFAULTS.bankPitchGain,
        d_roll: RESCUE_DEFAULTS.bankYawGain,
        f_roll: RESCUE_DEFAULTS.shuttleDistance,
        d_min_roll: RESCUE_DEFAULTS.shuttleCount,
        p_pitch: RESCUE_DEFAULTS.ascendPitch,
        i_pitch: RESCUE_DEFAULTS.midPitch,
        d_pitch: RESCUE_DEFAULTS.landingPitch,
        f_pitch: RESCUE_DEFAULTS.altHoldGain,
        d_min_pitch: RESCUE_DEFAULTS.landingSpeed,
        p_yaw: RESCUE_DEFAULTS.sbankGain,
        i_yaw: RESCUE_DEFAULTS.sbankPitchGain,
        d_yaw: RESCUE_DEFAULTS.descentAlt,
        f_yaw: RESCUE_DEFAULTS.headingYawGain,
        d_min_yaw: RESCUE_DEFAULTS.landingAlt,
    };
    const mc = {
        gps_rescue_min_sats: 8,
        gps_rescue_allow_arming_without_fix: 0,
        gps_rescue_use_mag: 1,
        gps_rescue_alt_mode: 0,
        gps_rescue_initial_climb: 10,
        gps_rescue_return_alt: 30,
        gps_rescue_ground_speed: 750,
        gps_rescue_max_angle: 45,
        gps_rescue_descent_dist: 20,
        gps_rescue_throttle_min: 1100,
        gps_rescue_throttle_hover: 1275,
        gps_rescue_throttle_max: 1700,
        gps_rescue_yaw_p: 20,
        gps_rescue_pitch_cutoff: 75,
        gps_rescue_disarm_threshold: 20,
        gps_rescue_min_start_dist: 15,
        gps_rescue_sanity_checks: 2,
        gps_rescue_ascend_rate: 750,
        gps_rescue_descend_rate: 150,
        gps_rescue_landing_alt: 4,
        gps_rescue_roll_mix: 150,
        gps_rescue_imu_yaw_gain: 10,
        gps_rescue_throttle_p: 15,
        gps_rescue_throttle_i: 15,
        gps_rescue_throttle_d: 20,
        gps_rescue_velocity_p: 8,
        gps_rescue_velocity_i: 40,
        gps_rescue_velocity_d: 12,
    };
    return { mag: true, fw, mc };
}

function cloneY3RescueSettings(settings) {
    return {
        mag: settings.mag,
        fw: { ...settings.fw },
        mc: { ...settings.mc },
    };
}

// pid.h PID_*_DEFAULT, pid.c resetPidProfile
const DEFAULT_BETAFLIGHT_PIDS = [
    [45, 80, 30], // ROLL
    [47, 84, 34], // PITCH
    [45, 80, 0], // YAW
    [50, 75, 75], // LEVEL
    [40, 0, 0], // MAG
];

// controlrate_profile.c pgResetFn_controlRateProfiles
const DEFAULT_BETAFLIGHT_RC_TUNING = {
    RC_RATE: 0.07,
    RC_EXPO: 0,
    roll_rate: 0.67,
    pitch_rate: 0.67,
    yaw_rate: 0.67,
    throttle_MID: 0.5,
    throttle_EXPO: 0,
    RC_YAW_EXPO: 0,
    rcYawRate: 0.07,
    rcPitchRate: 0.07,
    RC_PITCH_EXPO: 0,
    throttleLimitType: 0,
    throttleLimitPercent: 100,
    roll_rate_limit: 1998,
    pitch_rate_limit: 1998,
    yaw_rate_limit: 1998,
    rates_type: 3, // RATES_TYPE_ACTUAL
    throttle_HOVER: 0.5,
};

// pid.c resetPidProfile, gyro.c pgResetFn_gyroConfig, pg/dyn_notch.c, pg/rpm_filter.c
const DEFAULT_BETAFLIGHT_FILTER_CONFIG = {
    gyro_hardware_lpf: 0,
    gyro_lowpass_hz: 250,
    gyro_lowpass_dyn_min_hz: 250,
    gyro_lowpass_dyn_max_hz: 500,
    gyro_lowpass_type: 0,
    gyro_lowpass2_hz: 500,
    gyro_lowpass2_type: 0,
    gyro_notch_hz: 0,
    gyro_notch_cutoff: 0,
    gyro_notch2_hz: 0,
    gyro_notch2_cutoff: 0,
    dterm_lowpass_hz: 75,
    dterm_lowpass_dyn_min_hz: 75,
    dterm_lowpass_dyn_max_hz: 150,
    dterm_lowpass_type: 0,
    dterm_lowpass2_hz: 150,
    dterm_lowpass2_type: 0,
    dyn_lpf_curve_expo: 5,
    dterm_notch_hz: 0,
    dterm_notch_cutoff: 0,
    yaw_lowpass_hz: 100,
    dyn_notch_q: 300,
    dyn_notch_min_hz: 100,
    dyn_notch_max_hz: 600,
    dyn_notch_count: 3,
    gyro_rpm_notch_harmonics: 3,
    gyro_rpm_notch_min_hz: 100,
    gyro_rpm_notch_fade_range_hz: 50,
    gyro_rpm_notch_q: 500,
    gyro_rpm_notch_weights: [100, 100, 100],
};

// rx.h SERIALRX_CRSF, pg/rx.c pgResetFn_rxConfig
const DEFAULT_BETAFLIGHT_RX_CONFIG = {
    serialrx_provider: 9,
};

const DEFAULT_BETAFLIGHT_ADVANCED_TUNING = {
    antiGravityGain: 80,
    itermRotation: 0,
    itermRelax: 1,
    itermRelaxType: 1,
    itermRelaxCutoff: 15,
    throttleBoost: 5,
    acroTrainerAngleLimit: 20,
    feedforwardRoll: 120,
    feedforwardPitch: 125,
    feedforwardYaw: 120,
    dMaxRoll: 40,
    dMaxPitch: 46,
    dMaxYaw: 0,
    dMaxGain: 37,
    dMaxAdvance: 20,
    useIntegratedYaw: 0,
    integratedYawRelax: 200,
    motorOutputLimit: 100,
    autoProfileCellCount: -1,
    idleMinRpm: 0,
    feedforward_averaging: 1,
    feedforward_smooth_factor: 65,
    feedforward_boost: 15,
    feedforward_max_rate_limit: 90,
    feedforward_jitter_factor: 7,
    vbat_sag_compensation: 0,
    thrustLinearization: 0,
    tpaMode: 1,
    tpaRate: 0.65,
    tpaBreakpoint: 1350,
};

const VirtualFC = {
    _isAutopilot: false,
    _pidProfiles: [],
    _vtolProfiles: [],
    _y3RescueSettings: null,
    _virtualCliValues: {},

    _initProfiles(virtualFC) {
        const isAutopilot = this._isAutopilot;
        const profileCount = isAutopilot ? AUTOPILOT_PID_PROFILE_COUNT : Y3_PID_PROFILE_COUNT;
        const defaultPids = virtualFC.PIDS.map((pid, index) => DEFAULT_BETAFLIGHT_PIDS[index]?.slice() ?? pid.slice());
        const defaultFilter = { ...virtualFC.FILTER_CONFIG, ...DEFAULT_BETAFLIGHT_FILTER_CONFIG };
        const defaultAdvanced = { ...virtualFC.ADVANCED_TUNING, ...DEFAULT_BETAFLIGHT_ADVANCED_TUNING };

        this._pidProfiles = Array.from({ length: profileCount }, (_, index) => {
            const pids = clonePids(defaultPids);
            const advancedTuning = { ...defaultAdvanced };
            if (isAutopilot && index === RESCUE_PROFILE_INDEX) {
                applyRescueParams(pids, advancedTuning, RESCUE_DEFAULTS);
            }
            return {
                pids,
                filterConfig: { ...defaultFilter },
                advancedTuning,
            };
        });

        if (isAutopilot) {
            this._vtolProfiles = [
                {
                    mixerConfig: { mixer: MIXER_AIRPLANE, reverseMotorDir: 0 },
                    motorCount: 1,
                    servoConfig: createDefaultServoConfigs(),
                    servoRules: createDefaultServoRules(VTOL_PROFILE_AIRPLANE),
                    gpsRescue: createDefaultGpsRescue(VTOL_PROFILE_TRICOPTER), // matches autopilot pg/gps_rescue.c defaults
                },
            ];
            this._y3RescueSettings = null;
            this._virtualCliValues = {
                gps_rescue_use_mag: "ON",
                gps_rescue_use_takeoff_path: "ON",
                gps_rescue_pitch_cutoff: "75",
                gps_rescue_disarm_threshold: "20",
            };
        } else {
            this._vtolProfiles = [VTOL_PROFILE_AIRPLANE, VTOL_PROFILE_TRICOPTER].map((vtolProfile) => {
                const mixer = vtolProfile === VTOL_PROFILE_AIRPLANE ? MIXER_AIRPLANE : MIXER_TRI;
                return {
                    mixerConfig: {
                        mixer,
                        reverseMotorDir: 0,
                    },
                    motorCount: getDefaultMotorCountForMixer(mixer),
                    servoConfig: createDefaultServoConfigs(),
                    servoRules: createDefaultServoRules(vtolProfile),
                    gpsRescue: createDefaultGpsRescue(vtolProfile),
                };
            });
            this._y3RescueSettings = createDefaultY3RescueSettings();
            this._virtualCliValues = {
                vtol_mc2fw_delay_ms: "0",
                vtol_fw2mc_delay_ms: "0",
                vtol_mc2fw_tilt_ms: "0",
                vtol_fw2mc_tilt_ms: "0",
                vtol_mc2fw_motor_delay_ms: "0",
                vtol_mc2fw_motor_fade_ms: "0",
                vtol_mc2fw_roll_gain: "100",
                vtol_mc2fw_yaw_motor_gain: "100",
                vtol_mc2fw_yaw_servo_gain: "100",
                vtol_mc2fw_pitch_gain: "100",
                vtol_mc2fw_lift_comp: "0",
                vtol_fw2mc_roll_gain: "100",
                vtol_fw2mc_yaw_motor_gain: "100",
                vtol_fw2mc_yaw_servo_gain: "100",
                vtol_fw2mc_min_throttle: "1000",
                vtol_trans_iterm_carry: "100",
                vtol_trans_force_angle: "ON",
                vtol_tail_ff: "20",
                vtol_tail_idle: "6",
                vtol_tail_max: "100",
                vtol_level_pitch: "0",
                servo_pwm_rate: "50",
                runaway_takeoff_prevention: "ON",
                acc_trim_roll: "0",
                acc_trim_pitch: "0",
            };
        }
    },

    _getVtolSlot(pidProfileIndex) {
        if (this._isAutopilot) {
            return this._vtolProfiles[0];
        }
        return this._vtolProfiles[vtolProfileFromPidProfile(pidProfileIndex)];
    },

    selectPidProfile(pidProfileIndex) {
        const idx = Number(pidProfileIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= this._pidProfiles.length) {
            return;
        }
        const pidSlot = this._pidProfiles[idx];
        const vtolSlot = this._getVtolSlot(idx);
        if (!pidSlot || !vtolSlot) {
            return;
        }

        FC.CONFIG.profile = idx;

        FC.PIDS = clonePids(pidSlot.pids);
        FC.PIDS_ACTIVE = clonePids(pidSlot.pids);
        FC.FILTER_CONFIG = { ...FC.FILTER_CONFIG, ...pidSlot.filterConfig };
        FC.ADVANCED_TUNING = { ...FC.ADVANCED_TUNING, ...pidSlot.advancedTuning };
        FC.ADVANCED_TUNING_ACTIVE = { ...FC.ADVANCED_TUNING };

        FC.MIXER_CONFIG.mixer = vtolSlot.mixerConfig.mixer;
        FC.MIXER_CONFIG.reverseMotorDir = vtolSlot.mixerConfig.reverseMotorDir;
        FC.MOTOR_CONFIG.motor_count = vtolSlot.motorCount;
        FC.SERVO_CONFIG = cloneServoConfigs(vtolSlot.servoConfig);
        FC.SERVO_RULES = cloneServoRules(vtolSlot.servoRules);
        FC.GPS_RESCUE = { ...FC.GPS_RESCUE, ...vtolSlot.gpsRescue };
    },

    handleVirtualCli(command) {
        const trimmed = String(command ?? "").trim();
        const getMatch = /^get\s+(\S+)$/i.exec(trimmed);
        if (getMatch) {
            const name = getMatch[1];
            if (Object.hasOwn(this._virtualCliValues, name)) {
                return [`${name} = ${this._virtualCliValues[name]}`];
            }
            return [`###ERROR IN get: INVALID NAME: ${name}###`];
        }
        const setMatch = /^set\s+(\S+)\s*=\s*(.+)$/i.exec(trimmed);
        if (setMatch) {
            const [, name, value] = setMatch;
            this._virtualCliValues[name] = value.trim();
            return [`${name} set to ${value.trim()}`];
        }
        return [];
    },

    handleVirtualMsp(code, data) {
        const activePid = FC.CONFIG.profile ?? 0;
        const pidSlot = this._pidProfiles[activePid];
        const vtolSlot = this._getVtolSlot(activePid);

        switch (code) {
            case MSPCodes.MSP_SELECT_SETTING: {
                const selection = Array.isArray(data) || ArrayBuffer.isView(data) ? data[0] : undefined;
                if (selection === undefined) {
                    break;
                }
                if (selection & 0x80) {
                    FC.CONFIG.rateProfile = selection & 0x7f;
                } else {
                    this.selectPidProfile(selection);
                }
                break;
            }
            case MSPCodes.MSP_SET_PID:
                if (pidSlot) {
                    pidSlot.pids = clonePids(FC.PIDS);
                    FC.PIDS_ACTIVE = clonePids(FC.PIDS);
                }
                break;
            case MSPCodes.MSP_SET_PID_ADVANCED:
                if (pidSlot) {
                    pidSlot.advancedTuning = { ...FC.ADVANCED_TUNING };
                    FC.ADVANCED_TUNING_ACTIVE = { ...FC.ADVANCED_TUNING };
                }
                break;
            case MSPCodes.MSP_SET_FILTER_CONFIG:
                if (pidSlot) {
                    pidSlot.filterConfig = { ...FC.FILTER_CONFIG };
                }
                break;
            case MSPCodes.MSP_SET_MIXER_CONFIG:
                if (vtolSlot) {
                    vtolSlot.mixerConfig = {
                        mixer: FC.MIXER_CONFIG.mixer,
                        reverseMotorDir: FC.MIXER_CONFIG.reverseMotorDir,
                    };
                    vtolSlot.motorCount = getDefaultMotorCountForMixer(FC.MIXER_CONFIG.mixer);
                    FC.MOTOR_CONFIG.motor_count = vtolSlot.motorCount;
                }
                break;
            case MSPCodes.MSP_SET_MOTOR_CONFIG:
                if (vtolSlot && FC.MOTOR_CONFIG?.motor_count) {
                    vtolSlot.motorCount = FC.MOTOR_CONFIG.motor_count;
                }
                break;
            case MSPCodes.MSP_SET_SERVO_CONFIGURATION:
                if (vtolSlot && Array.isArray(FC.SERVO_CONFIG)) {
                    vtolSlot.servoConfig = cloneServoConfigs(FC.SERVO_CONFIG);
                }
                break;
            case MSPCodes.MSP_SET_SERVO_MIX_RULE:
                if (vtolSlot && Array.isArray(FC.SERVO_RULES)) {
                    vtolSlot.servoRules = cloneServoRules(FC.SERVO_RULES);
                }
                break;
            case MSPCodes.MSP_SET_GPS_RESCUE:
            case MSPCodes.MSP_SET_GPS_RESCUE_PIDS:
                if (vtolSlot && FC.GPS_RESCUE) {
                    vtolSlot.gpsRescue = { ...FC.GPS_RESCUE };
                }
                break;
            case MSPCodes.MSP_STATUS_EX:
            case MSPCodes.MSP_EEPROM_WRITE:
                return {};
            case MSPCodes.MSP2_Y3_RESCUE:
                if (!this._y3RescueSettings) {
                    this._y3RescueSettings = createDefaultY3RescueSettings();
                }
                return { rescue: cloneY3RescueSettings(this._y3RescueSettings) };
            case MSPCodes.MSP2_SET_Y3_RESCUE:
                if (Array.isArray(data) || ArrayBuffer.isView(data)) {
                    const bytes = new Uint8Array(data);
                    const decoded = decodeRescue(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
                    if (decoded) {
                        this._y3RescueSettings = decoded;
                    }
                }
                return {};
            case MSPCodes.MSP2_Y3_CRSF_TELEMETRY:
                if (!this._y3CrsfTelemetry) {
                    this._y3CrsfTelemetry = { mode: 1, linkRate: 250, linkRatio: 8 };
                }
                return { crsfTelemetry: { ...this._y3CrsfTelemetry } };
            case MSPCodes.MSP2_SET_Y3_CRSF_TELEMETRY:
                if (Array.isArray(data) || ArrayBuffer.isView(data)) {
                    const bytes = new Uint8Array(data);
                    if (bytes.length >= 5) {
                        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
                        this._y3CrsfTelemetry = {
                            mode: view.getUint8(0),
                            linkRate: view.getUint16(1, true),
                            linkRatio: view.getUint16(3, true),
                        };
                    }
                }
                return {};
            default:
                break;
        }
    },

    // these values are manufactured to unlock all the functionality of the configurator, they dont represent actual hardware
    setVirtualConfig() {
        const virtualFC = FC;

        virtualFC.resetState();
        virtualFC.CONFIG.deviceIdentifier = 0;

        this._isAutopilot = CONFIGURATOR.virtualApiVersion === AUTOPILOT_API_VERSION;
        virtualFC.CONFIG.flightControllerVersion = "4.5.4";
        virtualFC.CONFIG.flightControllerIdentifier = "BTFL";
        virtualFC.CONFIG.apiVersion = CONFIGURATOR.virtualApiVersion;
        virtualFC.CONFIG.numProfiles = this._isAutopilot ? AUTOPILOT_PID_PROFILE_COUNT : Y3_PID_PROFILE_COUNT;
        virtualFC.CONFIG.profile = 0;

        virtualFC.CONFIG.cpuTemp = 48;

        virtualFC.CONFIG.buildInfo = "now";
        virtualFC.CONFIG.buildOptions = [
            "USE_ESC_SENSOR",
            "USE_DASHBOARD",
            "USE_GPS",
            "USE_LED_STRIP",
            "USE_OSD",
            "USE_VTX",
            "USE_SOFTSERIAL",
            "USE_SONAR",
            "USE_TELEMETRY",
            "USE_SERVOS",
            "USE_TRANSPONDER",
            "USE_SERIALRX_CRSF",
            "USE_SERIALRX_SBUS",
            "USE_DSHOT",
            "USE_FLIGHT_PLAN",
        ];

        virtualFC.CONFIG.craftName = "BetaFlight";
        virtualFC.CONFIG.pilotName = "BF pilot";

        virtualFC.FEATURE_CONFIG.features = new Features(FC.CONFIG);
        virtualFC.FEATURE_CONFIG.features.setMask(0);
        virtualFC.FEATURE_CONFIG.features.enable("ESC_SENSOR");
        virtualFC.FEATURE_CONFIG.features.enable("GPS");
        virtualFC.FEATURE_CONFIG.features.enable("LED_STRIP");
        virtualFC.FEATURE_CONFIG.features.enable("OSD");
        virtualFC.FEATURE_CONFIG.features.enable("SONAR");
        virtualFC.FEATURE_CONFIG.features.enable("TELEMETRY");
        virtualFC.FEATURE_CONFIG.features.enable("TRANSPONDER");
        virtualFC.FEATURE_CONFIG.features.enable("RX_SERIAL");

        virtualFC.BEEPER_CONFIG.beepers = new Beepers(FC.CONFIG);
        virtualFC.BEEPER_CONFIG.dshotBeaconConditions = new Beepers(FC.CONFIG, ["RX_LOST", "RX_SET"]);
        virtualFC.BEEPER_CONFIG.dshotBeaconTone = 1;

        virtualFC.MIXER_CONFIG.mixer = MIXER_AIRPLANE;

        virtualFC.MOTOR_DATA = Array.from({ length: 8 });
        virtualFC.MOTOR_3D_CONFIG = {
            deadband3d_low: 1406,
            deadband3d_high: 1514,
            neutral: 1460,
        };
        virtualFC.MOTOR_CONFIG = {
            minthrottle: 1070,
            maxthrottle: 2000,
            mincommand: 1000,
            motor_count: 2,
            motor_poles: 14,
            use_dshot_telemetry: true,
            use_esc_sensor: false,
        };

        virtualFC.SERVO_CONFIG = Array.from({ length: 8 });

        for (let i = 0; i < virtualFC.SERVO_CONFIG.length; i++) {
            virtualFC.SERVO_CONFIG[i] = {
                middle: 1500,
                min: 1000,
                max: 2000,
                indexOfChannelToForward: 255,
                rate: 100,
                reversedInputSources: 0,
            };
        }

        virtualFC.ADJUSTMENT_RANGES = Array.from({ length: 16 });

        for (let i = 0; i < virtualFC.ADJUSTMENT_RANGES.length; i++) {
            virtualFC.ADJUSTMENT_RANGES[i] = {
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
            };
        }

        virtualFC.SERIAL_CONFIG.ports = Array.from({ length: 6 });

        virtualFC.SERIAL_CONFIG.ports[0] = {
            identifier: 20,
            auxChannelIndex: 0,
            functions: ["MSP"],
            msp_baudrate: 115200,
            gps_baudrate: 57600,
            telemetry_baudrate: "AUTO",
            blackbox_baudrate: 115200,
        };

        for (let i = 1; i < virtualFC.SERIAL_CONFIG.ports.length; i++) {
            virtualFC.SERIAL_CONFIG.ports[i] = {
                identifier: i - 1,
                auxChannelIndex: 0,
                functions: [],
                msp_baudrate: 115200,
                gps_baudrate: 57600,
                telemetry_baudrate: "AUTO",
                blackbox_baudrate: 115200,
            };
        }

        virtualFC.LED_STRIP = Array.from({ length: 256 });

        for (let i = 0; i < virtualFC.LED_STRIP.length; i++) {
            virtualFC.LED_STRIP[i] = {
                x: 0,
                y: 0,
                functions: ["c"],
                color: 0,
                directions: [],
                parameters: 0,
            };
        }

        virtualFC.ANALOG = {
            voltage: 12,
            mAhdrawn: 1200,
            rssi: 100,
            amperage: 3,
        };

        virtualFC.CONFIG.sampleRateHz = 12000;
        virtualFC.PID_ADVANCED_CONFIG.pid_process_denom = 2;
        virtualFC.PID_ADVANCED_CONFIG.fast_pwm_protocol = 6; // DSHOT300
        virtualFC.PID_ADVANCED_CONFIG.debugModeCount = getDebugModes(virtualFC.CONFIG.apiVersion).length;
        virtualFC.PIDS = virtualFC.PIDS.map((pid, index) => DEFAULT_BETAFLIGHT_PIDS[index]?.slice() ?? pid);
        virtualFC.PIDS_ACTIVE = virtualFC.PIDS.map((pid) => pid.slice());
        // pid.c simplified_pids_mode RPY; fc.js DEFAULT_TUNING_SLIDERS (all multipliers 100 = 1.0)
        virtualFC.TUNING_SLIDERS = {
            ...virtualFC.TUNING_SLIDERS,
            ...virtualFC.getSliderDefaults(),
        };
        virtualFC.RC_TUNING = {
            ...virtualFC.RC_TUNING,
            ...DEFAULT_BETAFLIGHT_RC_TUNING,
        };
        virtualFC.FILTER_CONFIG = {
            ...virtualFC.FILTER_CONFIG,
            ...DEFAULT_BETAFLIGHT_FILTER_CONFIG,
        };
        virtualFC.ADVANCED_TUNING = {
            ...virtualFC.ADVANCED_TUNING,
            ...DEFAULT_BETAFLIGHT_ADVANCED_TUNING,
        };
        virtualFC.ADVANCED_TUNING_ACTIVE = { ...virtualFC.ADVANCED_TUNING };
        virtualFC.RX_CONFIG = {
            ...virtualFC.RX_CONFIG,
            ...DEFAULT_BETAFLIGHT_RX_CONFIG,
        };

        virtualFC.BLACKBOX = {
            ...virtualFC.BLACKBOX,
            supported: true,
            blackboxDevice: 1, // Onboard flash
        };

        virtualFC.BATTERY_CONFIG = {
            vbatmincellvoltage: 3.7,
            vbatmaxcellvoltage: 4.3,
            vbatwarningcellvoltage: 3.8,
            capacity: 5000,
            voltageMeterSource: 2,
            currentMeterSource: 3,
        };

        virtualFC.BATTERY_STATE = {
            cellCount: 4,
            voltage: 16.1,
            mAhDrawn: 3000,
            amperage: 2,
        };

        virtualFC.DATAFLASH = {
            ready: true,
            supported: true,
            sectors: 1024,
            totalSize: 40000,
            usedSize: 10000,
        };

        virtualFC.SDCARD = {
            supported: true,
            state: 1,
            freeSizeKB: 1024,
            totalSizeKB: 2048,
        };

        virtualFC.SENSOR_ALIGNMENT = { ...FC.SENSOR_ALIGNMENT };
        virtualFC.SENSOR_ALIGNMENT.gyro_to_use = 0;
        virtualFC.SENSOR_ALIGNMENT.gyro_enable_mask = (1 << 8) - 1; // Used for API v1.47+
        virtualFC.SENSOR_ALIGNMENT.gyro_detection_flags = semver.gte(virtualFC.CONFIG.apiVersion, API_VERSION_1_47)
            ? 3
            : 1;

        virtualFC.SENSOR_DATA = { ...FC.SENSOR_DATA };

        virtualFC.RC = {
            channels: Array.from({ length: 16 }),
            active_channels: 16,
        };
        for (let i = 0; i < virtualFC.RC.channels.length; i++) {
            virtualFC.RC.channels[i] = 1500;
        }

        // from https://betaflight.com/docs/development/Modes or msp/msp_box.c
        virtualFC.AUX_CONFIG = [
            "ARM",
            "ANGLE",
            "HORIZON",
            "ANTI GRAVITY",
            "MAG",
            "HEADFREE",
            "HEADADJ",
            "CAMSTAB",
            "PASSTHRU",
            "BEEPERON",
            "LEDLOW",
            "CALIB",
            "OSD DISABLE",
            "TELEMETRY",
            "SERVO1",
            "SERVO2",
            "SERVO3",
            "BLACKBOX",
            "FAILSAFE",
            "AIR MODE",
            "3D DISABLE",
            "FPV ANGLE MIX",
            "BLACKBOX ERASE",
            "CAMERA CONTROL 1",
            "CAMERA CONTROL 2",
            "CAMERA CONTROL 3",
            "FLIP OVER AFTER CRASH",
            "BOXPREARM",
            "BEEP GPS SATELLITE COUNT",
            "VTX PIT MODE",
            "USER1",
            "USER2",
            "USER3",
            "USER4",
            "PID AUDIO",
            "PARALYZE",
            "GPS RESCUE",
            "ACRO TRAINER",
            "VTX CONTROL DISABLE",
            "LAUNCH CONTROL",
            "MSP OVERRIDE",
            "STICK COMMANDS DISABLE",
            "BEEPER MUTE",
            "READY",
            "LAP TIMER RESET",
        ];

        if (semver.gte(virtualFC.CONFIG.apiVersion, API_VERSION_1_47)) {
            addArrayElementAfter(virtualFC.AUX_CONFIG, "HORIZON", "ALT_HOLD");
            addArrayElementAfter(virtualFC.AUX_CONFIG, "CAMSTAB", "POS_HOLD");
            addArrayElementAfter(virtualFC.AUX_CONFIG, "GPS RESCUE", "AUTOPILOT");
            addArrayElement(virtualFC.AUX_CONFIG, "CHIRP");
        }

        FC.AUX_CONFIG_IDS = [
            0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 15, 17, 19, 20, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35,
            36, 37, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56,
        ];

        for (let i = 0; i < 16; i++) {
            virtualFC.RXFAIL_CONFIG[i] = {
                mode: 1,
                value: 1500,
            };
        }

        // 11 1111 (pass bitchecks)
        virtualFC.CONFIG.activeSensors = semver.gte(virtualFC.CONFIG.apiVersion, API_VERSION_1_47) ? 127 : 63;

        virtualFC.SENSOR_CONFIG_ACTIVE = {
            gyro_hardware: 2, // MPU6050
            acc_hardware: 3, // MPU6050
            baro_hardware: 4, // BMP280
            mag_hardware: 5, // QMC5883
            sonar_hardware: 1, // HCSR04
            opticalflow_hardware: 1, // MT01
        };

        // For API v1.47+, set dual gyro hardware IDs
        virtualFC.GYRO_SENSOR.gyro_hardware[0] = 13;
        virtualFC.GYRO_SENSOR.gyro_hardware[1] = 22;

        virtualFC.SENSOR_DATA.sonars = 231;

        virtualFC.GPS_CONFIG = {
            provider: 1,
            ublox_sbas: 1,
            auto_config: 1,
            auto_baud: 0,
            home_point_once: 1,
            ublox_use_galileo: 1,
        };

        virtualFC.GPS_DATA = sampleGpsData;

        // Initialize virtual profiles (Y3 VTOL 6-profile or Autopilot 4-profile) and hook virtual MSP/CLI
        this._initProfiles(virtualFC);
        this.selectPidProfile(0);
        MSP.virtualHandler = (code, data) => this.handleVirtualMsp(code, data);
        MSP.virtualCliHandler = (cmd) => this.handleVirtualCli(cmd);
    },

    setupVirtualOSD() {
        const virtualOSD = OSD;

        virtualOSD.data.video_system = 1; // PAL
        virtualOSD.data.unit_mode = 1; // METRIC

        virtualOSD.virtualMode = {
            itemPositions: Array.from({ length: 77 }),
            statisticsState: [],
            warningFlags: 0,
            timerData: [],
        };

        virtualOSD.data.state = {
            haveMax7456Configured: true,
            haveMax7456Video: true,
            haveOsdFeature: true,
            haveMax7456FontDeviceConfigured: true,
            isMax7456FontDeviceDetected: true,
            haveSomeOsd: true,
        };

        virtualOSD.data.parameters = {
            cameraFrameWidth: 30,
            cameraFrameHeight: 30,
        };

        virtualOSD.data.osd_profiles = {
            number: 3,
            selected: 0,
        };

        virtualOSD.data.alarms = {
            rssi: { display_name: i18n.getMessage("osdTimerAlarmOptionRssi"), value: 0 },
            cap: { display_name: i18n.getMessage("osdTimerAlarmOptionCapacity"), value: 0 },
            alt: { display_name: i18n.getMessage("osdTimerAlarmOptionAltitude"), value: 0 },
            time: { display_name: "Minutes", value: 0 },
        };
    },
};

const sampleGpsData = {
    fix: 2,
    numSat: 10,
    latitude: 375665000,
    longitude: 1269780000,
    alt: 0,
    speed: 0,
    ground_course: 1337,
    positionalDop: 0,
    distanceToHome: 0,
    directionToHome: 0,
    update: 0,
    chn: [
        0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 6, 6, 6, 6, 6, 6, 6, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255,
        255, 255, 255,
    ],
    svid: [1, 2, 10, 15, 18, 23, 26, 123, 136, 1, 15, 2, 3, 4, 9, 10, 16, 18, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    quality: [
        3, 95, 95, 95, 95, 95, 95, 23, 23, 1, 31, 20, 31, 23, 20, 17, 31, 31, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ],
    cno: [
        27, 37, 43, 37, 34, 47, 44, 42, 39, 0, 40, 24, 40, 35, 26, 0, 35, 41, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ],
};

export default VirtualFC;
