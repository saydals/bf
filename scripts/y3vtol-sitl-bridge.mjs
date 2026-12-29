import net from "node:net";
import crypto from "node:crypto";
import path from "node:path";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";

const WS_GUID = "258EAFA5-E914-47DA-95AB-C5AB0DC85B11";
const SITL_WS_PATH = "/sitl-ws";
const SITL_HOST = "127.0.0.1";
const SITL_PORT = Number.parseInt(process.env.Y3VTOL_SITL_PORT || "5761", 10);
const DEFAULT_SITL_BIN = "/root/y3vtol/obj/main/betaflight_SITL.elf";

/** @type {import("node:child_process").ChildProcess | null} */
let sitlProcess = null;

function resolveSitlBin() {
    return process.env.Y3VTOL_SITL_BIN || DEFAULT_SITL_BIN;
}

function canConnectTcp(host, port, timeoutMs = 300) {
    return new Promise((resolve) => {
        const socket = new net.Socket();
        let settled = false;
        const done = (ok) => {
            if (settled) return;
            settled = true;
            socket.destroy();
            resolve(ok);
        };
        socket.setTimeout(timeoutMs);
        socket.once("connect", () => done(true));
        socket.once("timeout", () => done(false));
        socket.once("error", () => done(false));
        socket.connect(port, host);
    });
}

async function ensureSitlRunning() {
    if (await canConnectTcp(SITL_HOST, SITL_PORT)) {
        return;
    }

    const binPath = resolveSitlBin();
    if (!existsSync(binPath)) {
        throw new Error(
            `Y3 VTOL SITL binary not found at ${binPath}. Build it with 'make TARGET=SITL GCC_REQUIRED_VERSION=13.2.1' in /root/y3vtol.`,
        );
    }

    if (!sitlProcess || sitlProcess.killed || sitlProcess.exitCode !== null) {
        const cwd = process.env.Y3VTOL_SITL_CWD || path.resolve(path.dirname(binPath), "..", "..");
        console.log(`[Y3VTOL-SITL] Spawning ${binPath} (cwd: ${cwd})`);
        sitlProcess = spawn(binPath, [], {
            cwd,
            stdio: "ignore",
        });
        sitlProcess.on("exit", (code, signal) => {
            console.log(`[Y3VTOL-SITL] Process exited (code=${code}, signal=${signal})`);
            sitlProcess = null;
        });
        sitlProcess.on("error", (err) => {
            console.error(`[Y3VTOL-SITL] Failed to start process:`, err);
            sitlProcess = null;
        });
    }

    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
        if (await canConnectTcp(SITL_HOST, SITL_PORT, 200)) {
            return;
        }
        await new Promise((r) => setTimeout(r, 100));
    }

    throw new Error(`Timed out waiting for Y3 VTOL SITL on tcp://${SITL_HOST}:${SITL_PORT}`);
}

function stopSitlProcess() {
    if (sitlProcess && !sitlProcess.killed && sitlProcess.exitCode === null) {
        try {
            sitlProcess.kill("SIGTERM");
        } catch {
            // ignore
        }
    }
    sitlProcess = null;
}

function encodeWsFrame(payload, opcode = 0x2) {
    const len = payload.length;
    let header;
    if (len < 126) {
        header = Buffer.allocUnsafe(2);
        header[0] = 0x80 | opcode;
        header[1] = len;
    } else if (len < 65536) {
        header = Buffer.allocUnsafe(4);
        header[0] = 0x80 | opcode;
        header[1] = 126;
        header.writeUInt16BE(len, 2);
    } else {
        header = Buffer.allocUnsafe(10);
        header[0] = 0x80 | opcode;
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(len), 2);
    }
    return Buffer.concat([header, payload]);
}

function createWsFrameParser(onFrame) {
    let buffer = Buffer.alloc(0);

    return (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);

        while (buffer.length >= 2) {
            const firstByte = buffer[0];
            const secondByte = buffer[1];
            const opcode = firstByte & 0x0f;
            const masked = (secondByte & 0x80) !== 0;
            let payloadLen = secondByte & 0x7f;
            let offset = 2;

            if (payloadLen === 126) {
                if (buffer.length < 4) return;
                payloadLen = buffer.readUInt16BE(2);
                offset = 4;
            } else if (payloadLen === 127) {
                if (buffer.length < 10) return;
                payloadLen = Number(buffer.readBigUInt64BE(2));
                offset = 10;
            }

            const maskLen = masked ? 4 : 0;
            if (buffer.length < offset + maskLen + payloadLen) return;

            let payload = buffer.subarray(offset + maskLen, offset + maskLen + payloadLen);
            if (masked) {
                const mask = buffer.subarray(offset, offset + 4);
                const unmasked = Buffer.allocUnsafe(payloadLen);
                for (let i = 0; i < payloadLen; i++) {
                    unmasked[i] = payload[i] ^ mask[i & 3];
                }
                payload = unmasked;
            } else {
                payload = Buffer.from(payload);
            }

            buffer = buffer.subarray(offset + maskLen + payloadLen);
            onFrame(opcode, payload);
        }
    };
}

function negotiateSubprotocol(headerValue) {
    if (!headerValue) return null;
    const requested = headerValue.split(",").map((s) => s.trim());
    if (requested.includes("binary")) return "binary";
    if (requested.includes("wsSerial")) return "wsSerial";
    return requested[0] || null;
}

/**
 * Vite dev-server plugin that bridges WebSocket `/sitl-ws` <-> TCP `127.0.0.1:5761`,
 * automatically starting `/root/y3vtol/obj/main/betaflight_SITL.elf` when needed.
 * @returns {import("vite").Plugin}
 */
export function y3vtolSitlBridgePlugin() {
    return {
        name: "y3vtol-sitl-bridge",
        configureServer(server) {
            if (!server.httpServer) return;

            server.httpServer.on("upgrade", async (req, socket, head) => {
                const pathname = (req.url || "").split("?")[0];
                if (pathname !== SITL_WS_PATH) {
                    return;
                }

                try {
                    await ensureSitlRunning();
                } catch (err) {
                    console.error("[Y3VTOL-SITL]", err.message);
                    socket.write(
                        `HTTP/1.1 503 Service Unavailable\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n${err.message}`,
                    );
                    socket.destroy();
                    return;
                }

                const key = req.headers["sec-websocket-key"];
                if (!key) {
                    socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
                    socket.destroy();
                    return;
                }

                const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
                const subprotocol = negotiateSubprotocol(req.headers["sec-websocket-protocol"]);

                const headers = [
                    "HTTP/1.1 101 Switching Protocols",
                    "Upgrade: websocket",
                    "Connection: Upgrade",
                    `Sec-WebSocket-Accept: ${accept}`,
                ];
                if (subprotocol) {
                    headers.push(`Sec-WebSocket-Protocol: ${subprotocol}`);
                }
                socket.write(`${headers.join("\r\n")}\r\n\r\n`);

                const tcp = net.connect(SITL_PORT, SITL_HOST);
                let closed = false;
                const closeBoth = () => {
                    if (closed) return;
                    closed = true;
                    tcp.destroy();
                    socket.destroy();
                };

                tcp.on("data", (data) => {
                    if (!closed && !socket.destroyed) {
                        socket.write(encodeWsFrame(data, 0x2));
                    }
                });
                tcp.on("error", (err) => {
                    console.error("[Y3VTOL-SITL] TCP error:", err.message);
                    closeBoth();
                });
                tcp.on("close", () => {
                    if (!closed && !socket.destroyed) {
                        socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
                    }
                    closeBoth();
                });

                const parseWs = createWsFrameParser((opcode, payload) => {
                    if (opcode === 0x8) {
                        // Close
                        if (!socket.destroyed) {
                            socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
                        }
                        closeBoth();
                    } else if (opcode === 0x9) {
                        // Ping -> Pong
                        if (!socket.destroyed) {
                            socket.write(encodeWsFrame(payload, 0xa));
                        }
                    } else if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
                        // Text / Binary / Continuation -> forward raw bytes to SITL TCP
                        if (!tcp.destroyed && payload.length > 0) {
                            tcp.write(payload);
                        }
                    }
                });

                socket.on("data", parseWs);
                socket.on("error", () => closeBoth());
                socket.on("close", () => closeBoth());

                if (head && head.length > 0) {
                    parseWs(head);
                }
            });

            server.httpServer.on("close", () => {
                stopSitlProcess();
            });
        },
    };
}
