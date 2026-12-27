import { describe, expect, it, vi } from "vitest";
import { Object3D } from "three";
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
    };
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
