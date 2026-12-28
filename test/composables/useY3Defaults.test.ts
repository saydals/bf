import { createApp, reactive, ref } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useY3Defaults } from "../../src/composables/motors/useY3Defaults";

const { status, send, reconnect } = vi.hoisted(() => ({
    status: vi.fn(),
    send: vi.fn(),
    reconnect: vi.fn(),
}));
vi.mock("@/js/msp", () => ({ default: { promise: status } }));
vi.mock("@/js/fc", () => ({ default: { CONFIG: {} } }));
vi.mock("../../src/composables/useMspCliSession", () => ({
    isConnectionClosedError: () => false,
    isMspCliSupported: () => true,
    scheduleReconnect: reconnect,
    send,
}));
import FC from "../../src/js/fc";

let app: ReturnType<typeof createApp>;
let state: ReturnType<typeof useY3Defaults>;
const testing = ref(false);
const saving = ref(false);

beforeEach(() => {
    vi.clearAllMocks();
    FC.CONFIG = reactive({ apiVersion: "1.46.0", numProfiles: 6, mode: 0 });
    testing.value = saving.value = false;
    status.mockResolvedValue({ length: 20 });
    send.mockResolvedValue([]);
    app = createApp({
        setup() {
            state = useY3Defaults(testing, saving);
            return () => null;
        },
    });
    app.mount(document.createElement("div"));
});
afterEach(() => app.unmount());

it("only sends defaults on explicit confirmation and ignores a double click", async () => {
    await state.resetY3();
    expect(status).not.toHaveBeenCalled();
    state.confirmReset.value = true;
    await Promise.all([state.resetY3(), state.resetY3()]);
    expect(send).toHaveBeenCalledExactlyOnceWith("defaults", { timeoutMs: 5000 });
    expect(reconnect).toHaveBeenCalledOnce();
});

it("blocks motor testing, saves, arming and autopilot", async () => {
    state.confirmReset.value = true;
    testing.value = true;
    await state.resetY3();
    testing.value = false;
    saving.value = true;
    await state.resetY3();
    saving.value = false;
    FC.CONFIG.mode = 1;
    await state.resetY3();
    Object.assign(FC.CONFIG, { mode: 0, apiVersion: "1.50.0", numProfiles: 4 });
    expect(state.isY3.value).toBe(false);
    await state.resetY3();
    expect(send).not.toHaveBeenCalled();
});

it("stops on a corrupt status reply or arming during confirmation", async () => {
    state.confirmReset.value = true;
    status.mockResolvedValueOnce({ length: 20, crcError: true });
    await state.resetY3();
    expect(state.resetFailed.value).toBe(true);
    state.confirmReset.value = true;
    const pending = state.resetY3();
    FC.CONFIG.mode = 1;
    await pending;
    expect(send).not.toHaveBeenCalled();
    expect(reconnect).not.toHaveBeenCalled();
});
