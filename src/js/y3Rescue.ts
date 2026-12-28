export type Vehicle = "fw" | "mc";
export interface RescueSettings {
    mag: boolean;
    fw: Record<string, number>;
    mc: Record<string, number>;
}

export interface RescueField {
    cli: string;
    label: string;
    min: number;
    max: number;
    unit: string;
    scale: number;
    options?: string[];
    split?: boolean;
    pitch?: boolean;
    help?: string;
}

function gps(
    name: string,
    min: number,
    max: number,
    unit = "",
    scale = 1,
    extra: Partial<RescueField> = {},
): RescueField {
    return { cli: `gps_rescue_${name}`, label: `y3_${name}`, min, max, unit, scale, ...extra };
}

const toggle = { options: ["OFF", "ON"] };
const split = { split: true };

// Wire order matches y3RescueFields() in Y3's msp.c. Keep the mag slot even on non-MAG builds.
export const sharedFields = [
    gps("min_sats", 5, 50),
    gps("allow_arming_without_fix", 0, 1, "", 1, { ...toggle, ...split }),
    gps("use_mag", 0, 1, "", 1, toggle),
    gps("alt_mode", 0, 2, "", 1, { options: ["MAX_ALT", "FIXED_ALT", "CURRENT_ALT"] }),
    gps("initial_climb", 0, 100, "m", 1, split),
    gps("return_alt", 5, 1000, "m"),
    gps("ground_speed", 0, 3000, "m/s", 100, split),
    gps("max_angle", 30, 60, "°", 1, split),
    gps("descent_dist", 10, 500, "m", 1, split),
    gps("throttle_min", 1000, 2000, "µs", 1, split),
    gps("throttle_hover", 1000, 2000, "µs", 1, split),
    gps("throttle_max", 1000, 2000, "µs", 1, split),
    gps("yaw_p", 0, 255, "", 1, split),
    gps("pitch_cutoff", 10, 255, "Hz", 100, split),
    gps("disarm_threshold", 1, 250, "g", 10),
];
export const airplaneFields = [gps("bank_limit", 30, 90, "°"), gps("descent_bank", 15, 45, "°")];
export const tricopterFields = [
    gps("min_start_dist", 10, 30, "m"),
    gps("sanity_checks", 0, 2, "", 1, { options: ["OFF", "ON", "FS_ONLY"] }),
    gps("ascend_rate", 50, 2500, "m/s", 100),
    gps("descend_rate", 25, 500, "m/s", 100),
    gps("landing_alt", 1, 15, "m"),
    gps("roll_mix", 0, 250),
    gps("imu_yaw_gain", 5, 20),
    gps("throttle_p", 0, 255),
    gps("throttle_i", 0, 255),
    gps("throttle_d", 0, 255),
    gps("velocity_p", 0, 255),
    gps("velocity_i", 0, 255),
    gps("velocity_d", 0, 255),
];

const wingHelp: Record<string, string> = {
    DescentAlt: "y3DescentAltHelp",
    LandingAlt: "y3LandingAltHelp",
    AscendPitch: "y3AscendHelp",
    MidPitch: "y3MidHelp",
    LandingPitch: "y3LandingHelp",
    AltHoldGain: "y3AltHoldHelp",
    HeadingYawGain: "y3HeadingHelp",
};

function axis(name: string, labels: string[]): RescueField[] {
    return ["p", "i", "d", "f", "d_min"].map((slot, i) => ({
        cli: `${slot}_${name}`,
        label: `rescueTuning${labels[i]}`,
        help: wingHelp[labels[i]],
        min: 0,
        max: slot === "f" ? 1000 : 250,
        unit: "",
        scale: 1,
        pitch: name === "pitch" && i < 3,
    }));
}
export const wingGroups = [
    axis("roll", ["BankGain", "BankPitchGain", "BankYawGain", "ShuttleDistance", "ShuttleCount"]),
    axis("pitch", ["AscendPitch", "MidPitch", "LandingPitch", "AltHoldGain", "LandingSpeed"]),
    axis("yaw", ["SbankGain", "SbankPitchGain", "DescentAlt", "HeadingYawGain", "LandingAlt"]),
];

interface Section {
    title: string;
    modes: Vehicle[];
    groups: { title: string; fields: RescueField[] }[];
}

export function rescueSections(mag: boolean): Section[] {
    return [
        {
            title: "y3Shared",
            modes: ["fw", "mc"],
            groups: [
                { title: "y3Gps", fields: sharedFields.slice(0, mag ? 3 : 2) },
                { title: "y3Return", fields: sharedFields.slice(3, 9) },
                { title: "y3Control", fields: sharedFields.slice(9) },
            ],
        },
        {
            title: "y3Wing",
            modes: ["fw"],
            groups: [
                { title: "y3Bank", fields: airplaneFields },
                { title: "rescueTuningRollSection", fields: wingGroups[0] },
                { title: "rescueTuningPitchSection", fields: wingGroups[1] },
                { title: "rescueTuningYawSection", fields: wingGroups[2] },
            ],
        },
        {
            title: "y3Tri",
            modes: ["mc"],
            groups: [
                { title: "y3Approach", fields: tricopterFields.slice(0, 5) },
                { title: "y3Control", fields: tricopterFields.slice(5, 7) },
                { title: "y3ThrottlePid", fields: tricopterFields.slice(7, 10) },
                { title: "y3VelocityPid", fields: tricopterFields.slice(10) },
            ],
        },
    ];
}

const layout: [Vehicle, RescueField[]][] = [
    ["fw", sharedFields],
    ["mc", sharedFields],
    ["fw", airplaneFields],
    ["mc", tricopterFields],
    ["fw", wingGroups.flat()],
];
const version = 1;
const size = 2 + 2 * layout.reduce((sum, [, fields]) => sum + fields.length, 0);

export function decodeRescue(data: DataView): RescueSettings | undefined {
    if (data.byteLength !== size || data.getUint8(0) !== version || data.getUint8(1) > 1) {
        return undefined;
    }
    const settings: RescueSettings = { mag: !!data.getUint8(1), fw: {}, mc: {} };
    let offset = 2;
    for (const [mode, fields] of layout) {
        for (const field of fields) {
            settings[mode][field.cli] = data.getUint16(offset, true);
            offset += 2;
        }
    }
    return settings;
}

export function validField(field: RescueField, value: number): boolean {
    return Number.isInteger(value) && value >= field.min && value <= field.max;
}

export function validRescue(settings: RescueSettings): boolean {
    return layout.every(([mode, fields]) => {
        const values = settings[mode];
        return (
            fields.every((field) => validField(field, values[field.cli])) &&
            values.gps_rescue_throttle_min <= values.gps_rescue_throttle_hover &&
            values.gps_rescue_throttle_hover <= values.gps_rescue_throttle_max
        );
    });
}

export function encodeRescue(settings: RescueSettings): number[] {
    if (!validRescue(settings)) {
        throw new RangeError("Invalid Y3 rescue settings");
    }
    const bytes = [version, Number(settings.mag)];
    for (const [mode, fields] of layout) {
        for (const field of fields) {
            const value = settings[mode][field.cli];
            bytes.push(value & 255, value >> 8);
        }
    }
    return bytes;
}
