import { AnimationClip, NumberKeyframeTrack, Object3D } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import FC from "../../src/js/fc";
import Model from "../../src/js/model";

function createFakeScene() {
    const scene = new Object3D();
    scene.geometry = { dispose: vi.fn() };
    scene.material = { dispose: vi.fn(), map: { isTexture: true, dispose: vi.fn() } };
    return scene;
}

function createFakeModel() {
    return {
        _loadToken: 0,
        _modelFile: null,
        _disposed: false,
        _rotation: { x: 0.1, y: 0.2, z: 0.3 },
        _animMixer: null,
        _animAction: null,
        _animRoot: null,
        _animSegment: null,
        _animStart: 0,
        _animEnd: 0,
        _animTime: 0,
        _animMode: null,
        _animFrameId: null,
        _animLastTimestamp: null,
        useWebGLRenderer: true,
        modelWrapper: {
            add: vi.fn(),
            remove: vi.fn(),
            rotation: { x: 0, y: 0, z: 0 },
        },
        loadGLTF: vi.fn(),
        render: vi.fn(),
        applyCanvasRendererOptimizations: vi.fn(),
        applyRotation: Model.prototype.applyRotation,
        _initY3Animation: Model.prototype._initY3Animation,
        _setY3Mode: Model.prototype._setY3Mode,
        _applyAnimationTime: Model.prototype._applyAnimationTime,
        _advanceAnimation: Model.prototype._advanceAnimation,
        _startAnimationLoop: vi.fn(),
        _stopAnimationLoop: Model.prototype._stopAnimationLoop,
        _disposeAnimation: Model.prototype._disposeAnimation,
    };
}

function createFakeY3Gltf() {
    const scene = createFakeScene();
    const track = new NumberKeyframeTrack(".position[x]", [0, 1, 2, 3, 4], [0, 1, 2, 3, 4]);
    const clip = new AnimationClip("VTOL_120RPM_4s_counter", 4, [track]);
    return { scene, animations: [clip] };
}

describe("Model.setMixer", () => {
    it("loads the model matching the mixer and swaps it on change", () => {
        const model = createFakeModel();

        Model.prototype.setMixer.call(model, 14); // Airplane
        expect(model.loadGLTF).toHaveBeenCalledTimes(1);
        expect(model.loadGLTF.mock.calls[0][0]).toBe("airplane");

        const airplane = createFakeScene();
        model.loadGLTF.mock.calls[0][1](airplane);
        expect(model.model).toBe(airplane);
        expect(model.modelWrapper.add).toHaveBeenCalledWith(airplane);
        expect(model.modelWrapper.rotation.y).toBe(0.2);
        expect(airplane.rotation.x).toBe(0.1);
        expect(airplane.rotation.z).toBe(0.3);
        expect(model.render).toHaveBeenCalled();

        Model.prototype.setMixer.call(model, 1); // Tricopter
        Model.prototype.rotateBy.call(model, 0.2, 0.3, -0.1);
        expect(model.loadGLTF).toHaveBeenCalledTimes(2);
        expect(model.loadGLTF.mock.calls[1][0]).toBe("tricopter");

        const tricopter = createFakeScene();
        model.loadGLTF.mock.calls[1][1](tricopter);
        expect(model.model).toBe(tricopter);
        expect(model.modelWrapper.remove).toHaveBeenCalledWith(airplane);
        expect(model.modelWrapper.add).toHaveBeenLastCalledWith(tricopter);
        expect(tricopter.quaternion.equals(airplane.quaternion)).toBe(true);
        expect(model.modelWrapper.rotation.y).toBe(0.2);
        expect(airplane.geometry.dispose).toHaveBeenCalled();
        expect(airplane.material.dispose).toHaveBeenCalled();
        expect(airplane.material.map.dispose).toHaveBeenCalled();
    });

    it("uses the fallback model for custom mixers and skips duplicate model files", () => {
        const model = createFakeModel();

        Model.prototype.setMixer.call(model, 4); // Bicopter -> custom -> fallback
        expect(model.loadGLTF.mock.calls[0][0]).toBe("fallback");

        Model.prototype.setMixer.call(model, 4);
        expect(model.loadGLTF).toHaveBeenCalledTimes(1);
    });

    it("ignores stale loads and lets a failed load retry", () => {
        const model = createFakeModel();

        Model.prototype.setMixer.call(model, 14); // Airplane
        Model.prototype.setMixer.call(model, 1); // Tricopter

        const staleAirplane = createFakeScene();
        model.loadGLTF.mock.calls[0][1](staleAirplane);
        expect(model.model).toBeUndefined();
        expect(model.modelWrapper.add).not.toHaveBeenCalled();
        expect(staleAirplane.geometry.dispose).toHaveBeenCalled();

        const tricopter = createFakeScene();
        model.loadGLTF.mock.calls[1][1](tricopter);
        expect(model.model).toBe(tricopter);

        // Failed load resets tracking so a later request can retry.
        Model.prototype.setMixer.call(model, 14);
        model.loadGLTF.mock.calls[2][1](null);
        Model.prototype.setMixer.call(model, 14);
        expect(model.loadGLTF).toHaveBeenCalledTimes(4);
    });
});

describe("Model y3vtol animation segments", () => {
    const originalApiVersion = FC.CONFIG.apiVersion;
    const originalNumProfiles = FC.CONFIG.numProfiles;
    const originalProfile = FC.CONFIG.profile;

    afterEach(() => {
        FC.CONFIG.apiVersion = originalApiVersion;
        FC.CONFIG.numProfiles = originalNumProfiles;
        FC.CONFIG.profile = originalProfile;
    });

    it("keeps static gltf models for autopilot firmware", () => {
        FC.CONFIG.apiVersion = "1.50.0";
        FC.CONFIG.numProfiles = 4;
        const model = createFakeModel();

        Model.prototype.setMixer.call(model, 14, 0);
        expect(model.loadGLTF).toHaveBeenCalledTimes(1);
        expect(model.loadGLTF.mock.calls[0][0]).toBe("airplane");
    });

    it("starts airplane at 2..3s loop and transitions smoothly through 2..4s to 0..1s and back", () => {
        FC.CONFIG.apiVersion = "1.46.0";
        FC.CONFIG.numProfiles = 6;
        FC.CONFIG.profile = 0; // PID 1 -> airplane
        const model = createFakeModel();

        Model.prototype.setMixer.call(model, 14, 0);
        expect(model.loadGLTF).toHaveBeenCalledTimes(1);
        expect(model.loadGLTF.mock.calls[0][0]).toBe("y3vtol");

        const gltf = createFakeY3Gltf();
        model.loadGLTF.mock.calls[0][1](gltf.scene, gltf);

        // Initial airplane entry -> 2..3s loop
        expect(model._animSegment).toBe("airplaneLoop");
        expect(model._animTime).toBeCloseTo(2);

        // Loop wraps smoothly inside 2..3s
        model._advanceAnimation(0.08);
        expect(model._animTime).toBeCloseTo(2.08);
        for (let i = 0; i < 10; i++) {
            model._advanceAnimation(0.1);
        }
        expect(model._animSegment).toBe("airplaneLoop");
        expect(model._animTime).toBeCloseTo(2.08);

        // Airplane -> Tricopter (PID 4 = index 3): continues from current t through 4s into 0..1s
        Model.prototype.setMixer.call(model, 1, 3);
        expect(model.loadGLTF).toHaveBeenCalledTimes(1); // no reload
        expect(model._animSegment).toBe("airplaneToTri");
        expect(model._animTime).toBeCloseTo(2.08);
        expect(model._animEnd).toBe(4);

        // Advance past 4.0s -> smoothly enters tricopterLoop (0..1s) carrying overshoot
        for (let i = 0; i < 20; i++) {
            model._advanceAnimation(0.1);
        }
        expect(model._animSegment).toBe("tricopterLoop");
        expect(model._animTime).toBeCloseTo(0.08);

        // Tricopter -> Airplane (PID 2 = index 1): continues from current t through 2s into 2..3s
        Model.prototype.setMixer.call(model, 14, 1);
        expect(model.loadGLTF).toHaveBeenCalledTimes(1); // no reload
        expect(model._animSegment).toBe("triToAirplane");
        expect(model._animTime).toBeCloseTo(0.08);
        expect(model._animEnd).toBe(2);

        // Advance past 2.0s -> smoothly enters airplaneLoop (2..3s) carrying overshoot
        for (let i = 0; i < 20; i++) {
            model._advanceAnimation(0.1);
        }
        expect(model._animSegment).toBe("airplaneLoop");
        expect(model._animTime).toBeCloseTo(2.08);
    });

    it("mirrors tilt time continuously when switching direction mid-tilt", () => {
        FC.CONFIG.apiVersion = "1.46.0";
        FC.CONFIG.numProfiles = 6;
        const model = createFakeModel();

        Model.prototype.setMixer.call(model, 1, 3); // tricopter
        const gltf = createFakeY3Gltf();
        model.loadGLTF.mock.calls[0][1](gltf.scene, gltf);
        expect(model._animSegment).toBe("tricopterLoop");

        // Start tri -> airplane and move halfway through tilt (t = 1.4s)
        Model.prototype.setMixer.call(model, 14, 0);
        model._animTime = 1.4;

        // Flip back to tricopter mid-tilt -> mirrors to t = 5 - 1.4 = 3.6s in airplaneToTri
        Model.prototype.setMixer.call(model, 1, 4);
        expect(model._animSegment).toBe("airplaneToTri");
        expect(model._animTime).toBeCloseTo(3.6);
        expect(model._animEnd).toBe(4);
    });
});
