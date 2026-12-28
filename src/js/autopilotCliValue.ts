/** Parse only the requested assignment, never the CLI's "Allowed values" list. */
export function parseAutopilotCliValue(lines: string[], name: string): number | null {
    for (const line of lines) {
        const match = line.trim().match(/^(\w+)\s*=\s*(ON|OFF|-?\d+)\s*$/);
        if (match?.[1] === name) {
            return match[2] === "ON" ? 1 : match[2] === "OFF" ? 0 : Number(match[2]);
        }
    }
    return null;
}
