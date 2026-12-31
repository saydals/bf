import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import FC from "./fc";
import { get as getConfig } from "./ConfigStorage";
import { CanvasRenderer } from "./utils/three/CanvasRenderer";

// generate mixer
export const mixerList = [
    { name: "Tricopter", pos: 0, model: "tricopter", image: "tri", motors: 3, servos: true },
    { name: "Quad +", pos: 1, model: "quad_x", image: "quad_p", motors: 4, servos: false },
    { name: "Quad X", pos: 2, model: "quad_x", image: "quad_x", motors: 4, servos: false },
    { name: "Bicopter", pos: 3, model: "custom", image: "bicopter", motors: 2, servos: true },
    { name: "Gimbal", pos: 4, model: "custom", image: "custom", motors: 0, servos: true },
    { name: "Y6", pos: 5, model: "y6", image: "y6", motors: 6, servos: false },
    { name: "Hex +", pos: 6, model: "hex_plus", image: "hex_p", motors: 6, servos: false },
    { name: "Flying Wing", pos: 7, model: "custom", image: "flying_wing", motors: 1, servos: true },
    { name: "Y4", pos: 8, model: "y4", image: "y4", motors: 4, servos: false },
    { name: "Hex X", pos: 9, model: "hex_x", image: "hex_x", motors: 6, servos: false },
    { name: "Octo X8", pos: 10, model: "custom", image: "octo_x8", motors: 8, servos: false },
    { name: "Octo Flat +", pos: 11, model: "custom", image: "octo_flat_p", motors: 8, servos: false },
    { name: "Octo Flat X", pos: 12, model: "custom", image: "octo_flat_x", motors: 8, servos: false },
    { name: "Airplane", pos: 13, model: "airplane", image: "airplane", motors: 1, servos: true },
    { name: "Heli 120", pos: 14, model: "custom", image: "custom", motors: 1, servos: true },
    { name: "Heli 90", pos: 15, model: "custom", image: "custom", motors: 0, servos: true },
    { name: "V-tail Quad", pos: 16, model: "quad_vtail", image: "vtail_quad", motors: 4, servos: false },
    { name: "Hex H", pos: 17, model: "custom", image: "custom", motors: 6, servos: false },
    { name: "PPM to SERVO", pos: 18, model: "custom", image: "custom", motors: 0, servos: true },
    { name: "Dualcopter", pos: 19, model: "custom", image: "custom", motors: 2, servos: true },
    { name: "Singlecopter", pos: 20, model: "custom", image: "custom", motors: 1, servos: true },
    { name: "A-tail Quad", pos: 21, model: "quad_atail", image: "atail_quad", motors: 4, servos: false },
    { name: "Custom", pos: 22, model: "custom", image: "custom", motors: 0, servos: false },
    { name: "Custom Airplane", pos: 23, model: "custom", image: "custom", motors: 1, servos: true },
    { name: "Custom Tricopter", pos: 24, model: "custom", image: "custom", motors: 3, servos: true },
    { name: "Quad X 1234", pos: 25, model: "quad_x", image: "quad_x_1234", motors: 4, servos: false },
    { name: "Octo X8 +", pos: 26, model: "custom", image: "custom", motors: 8, servos: false },
    //{ name: "Car", pos: 27, model: "car", image: "car", motors: 1, servos: true }, //  reserved for upcoming feature work
];

/** @param {object} [config] */
export function isY3VtolFirmware(config = FC.CONFIG) {
    return config?.apiVersion === "1.46.0" && config?.numProfiles === 6;
}

/** @param {number} [profileIndex] Zero-based PID profile index. */
export function getY3VtolModeFromProfile(profileIndex = FC.CONFIG?.profile ?? 0) {
    return profileIndex >= 3 ? "tricopter" : "airplane";
}

export const Y3_ANIM_SEGMENTS = {
    tricopterLoop: { start: 0, end: 1, loop: true, targetMode: "tricopter" },
    triToAirplane: { start: 0, end: 2, loop: false, targetMode: "airplane", next: "airplaneLoop" },
    airplaneLoop: { start: 2, end: 3, loop: true, targetMode: "airplane" },
    airplaneToTri: { start: 2, end: 4, loop: false, targetMode: "tricopter", next: "tricopterLoop" },
};

const Y3_MODEL_FILE = "y3vtol";
const MODEL_SCALE = 15 * 0.7;

/** @param {number} mixerMode One-based MSP mixer ID. */
function getModelFile(mixerMode) {
    if (isY3VtolFirmware()) {
        return Y3_MODEL_FILE;
    }

    let modelFile = mixerList[mixerMode - 1]?.model;

    // Temporary workaround for 'custom' model until akfreak's custom model is merged.
    if (modelFile === "custom") {
        modelFile = "fallback";
    }

    return modelFile;
}

function getModelPath(modelFile) {
    const ext = modelFile === Y3_MODEL_FILE ? "glb" : "gltf";
    return `./resources/models/${modelFile}.${ext}`;
}

/** @param {THREE.Object3D} root */
function disposeObject(root) {
    if (!root) {
        return;
    }

    root.traverse((node) => {
        if (node.geometry) {
            node.geometry.dispose();
        }
        if (!node.material) {
            return;
        }

        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) {
            for (const value of Object.values(material)) {
                if (value?.isTexture) {
                    value.dispose();
                }
            }
            material.dispose();
        }
    });
}

function getContentBoxSize(element) {
    const style = globalThis.getComputedStyle(element);
    const paddingX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
    const paddingY = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
    return {
        width: element.clientWidth - paddingX,
        height: element.clientHeight - paddingY,
    };
}

// 3D model
const Model = function (wrapper, canvas, options = {}) {
    // Configure model detail level (1-10, where 1 is lowest detail and 10 is highest)
    this.detailTolerance = 10; // Default value, can be modified
    this._modelScale = MODEL_SCALE * (options.scale ?? 1);

    this.useWebGLRenderer = this.canUseWebGLRenderer();

    this.wrapper = wrapper;
    this.canvas = canvas;
    this._loadToken = 0;
    this._modelFile = null;
    this._disposed = false;
    this._rotation = { x: 0, y: 0, z: 0 };
    this._animMixer = null;
    this._animAction = null;
    this._animRoot = null;
    this._animSegment = null;
    this._animStart = 0;
    this._animEnd = 0;
    this._animTime = 0;
    this._animMode = null;
    this._animFrameId = null;
    this._animLastTimestamp = null;

    if (this.useWebGLRenderer) {
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            alpha: true,
            antialias: true, // enable or disable antialiasing for performance
        });
    } else {
        console.log("Starting in low performance rendering mode");
        this.renderer = new CanvasRenderer({
            canvas: this.canvas,
            alpha: true,
        });
    }

    const { width, height } = getContentBoxSize(this.wrapper);
    this.renderer.setSize(width, height);

    // Setup scene
    this.scene = new THREE.Scene();
    this.modelWrapper = new THREE.Object3D();

    // Stationary camera
    const aspect = height > 0 ? width / height : 1;
    this.camera = new THREE.PerspectiveCamera(60, aspect, 1, 10000);
    // Keep horizontal framing constant when container is narrower than tall (e.g. Sensors tab).
    this.camera.position.z = this._getCameraDistance(aspect);

    // Setup lights (bright studio lighting for Three.js PBR GLB models)
    const light = new THREE.AmbientLight(0xffffff, 1.1);
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.0);
    const light2 = new THREE.DirectionalLight(new THREE.Color(1, 1, 1), 2.0);
    light2.position.set(1, 2, 1.5);
    const fillLight = new THREE.DirectionalLight(new THREE.Color(1, 1, 1), 1.2);
    fillLight.position.set(-1.5, 0.5, 1);

    // Add objects to scene
    this.scene.add(light);
    this.scene.add(hemiLight);
    this.scene.add(light2);
    this.scene.add(fillLight);
    this.scene.add(this.camera);
    this.scene.add(this.modelWrapper);

    this.setMixer(FC.MIXER_CONFIG.mixer);
};

/**
 * @param {number} mixerMode One-based MSP mixer ID.
 * @param {number} [profileIndex] Optional zero-based PID profile index (used by y3vtol).
 */
Model.prototype.setMixer = function (mixerMode, profileIndex) {
    const modelFile = getModelFile(mixerMode);
    if (this._disposed || !modelFile) {
        return;
    }

    const isY3 = modelFile === Y3_MODEL_FILE;
    const targetY3Mode = isY3 ? getY3VtolModeFromProfile(profileIndex) : null;

    if (modelFile === this._modelFile) {
        if (isY3) {
            this._setY3Mode(targetY3Mode, false);
        }
        return;
    }

    this._stopAnimationLoop();
    this._disposeAnimation();

    this._modelFile = modelFile;
    if (isY3) {
        this._animMode = targetY3Mode;
    } else {
        this._animMode = null;
    }
    const loadToken = ++this._loadToken;

    this.loadGLTF(modelFile, (model, gltf) => {
        if (loadToken !== this._loadToken || this._disposed) {
            if (model) {
                disposeObject(model);
            }
            return;
        }
        if (!model) {
            // Allow a later mixer change to retry loading.
            this._modelFile = null;
            return;
        }

        const previousModel = this.model;
        this.model = model;

        if (previousModel) {
            // Receiver accumulates stick input with rotateBy; Setup uses rotateTo.
            model.quaternion.copy(previousModel.quaternion);
            this.modelWrapper.remove(previousModel);
            disposeObject(previousModel);
        } else {
            this.applyRotation();
        }

        // Apply canvas renderer optimizations if needed
        if (!this.useWebGLRenderer) {
            this.applyCanvasRendererOptimizations();
        }

        this.modelWrapper.add(model);

        if (isY3 && gltf?.animations?.length) {
            this._initY3Animation(gltf, this._animMode ?? targetY3Mode);
        }

        this.render();
    });
};

Model.prototype._initY3Animation = function (gltf, initialMode) {
    this._disposeAnimation();
    const clip = gltf.animations[0];
    if (!clip) {
        return;
    }

    this._animRoot = gltf.scene;
    this._animMixer = new THREE.AnimationMixer(this._animRoot);
    this._animAction = this._animMixer.clipAction(clip);
    this._animAction.enabled = true;
    this._animAction.paused = false;
    this._animAction.setLoop(THREE.LoopRepeat, Infinity);
    this._animAction.play();

    this._setY3Mode(initialMode, true);
};

/**
 * Transitions the y3vtol animation smoothly between airplane (2-3s) and tricopter (0-1s).
 *
 * Keyframe layout in y3vtol.glb (120 RPM = 2 rev/s, so all rotors are at identity at t=0,1,2,3,4):
 * - 0..1s: tricopter hover (tilt 0°)
 * - 1..2s: tricopter -> airplane (tilt 0° -> -90°)
 * - 2..3s: airplane flight (tilt -90°)
 * - 3..4s: airplane -> tricopter (tilt -90° -> 0°)
 *
 * @param {"airplane" | "tricopter"} targetMode
 * @param {boolean} [immediate=false] When true (initial entry), jump straight to the target loop.
 */
Model.prototype._setY3Mode = function (targetMode, immediate = false) {
    if (!targetMode) {
        return;
    }

    const prevMode = this._animMode;
    this._animMode = targetMode;

    if (!this._animMixer || !this._animAction) {
        return;
    }

    if (immediate || !this._animSegment) {
        const loopKey = targetMode === "tricopter" ? "tricopterLoop" : "airplaneLoop";
        const seg = Y3_ANIM_SEGMENTS[loopKey];
        this._animSegment = loopKey;
        this._animStart = seg.start;
        this._animEnd = seg.end;
        this._animTime = seg.start;
        this._applyAnimationTime();
        this._startAnimationLoop();
        return;
    }

    if (targetMode === prevMode) {
        return;
    }

    const curSeg = this._animSegment;
    const t = this._animTime;

    if (targetMode === "tricopter") {
        if (curSeg === "airplaneLoop") {
            // Continue smoothly from current frame in 2..3s through 3..4s into 0..1s.
            this._animSegment = "airplaneToTri";
            this._animStart = t;
            this._animEnd = Y3_ANIM_SEGMENTS.airplaneToTri.end;
        } else if (curSeg === "triToAirplane") {
            if (t <= 1) {
                // Tilt has not started yet; settle back into tricopter loop without jumping.
                this._animSegment = "tricopterLoop";
                this._animStart = Y3_ANIM_SEGMENTS.tricopterLoop.start;
                this._animEnd = Y3_ANIM_SEGMENTS.tricopterLoop.end;
            } else {
                // Mirror midpoint across the tilt curve (1..2s <-> 3..4s) so tilt angle stays continuous.
                this._animSegment = "airplaneToTri";
                this._animTime = 5 - t;
                this._animStart = this._animTime;
                this._animEnd = Y3_ANIM_SEGMENTS.airplaneToTri.end;
            }
        } else {
            const seg = Y3_ANIM_SEGMENTS.airplaneToTri;
            this._animSegment = "airplaneToTri";
            this._animStart = seg.start;
            this._animEnd = seg.end;
            this._animTime = seg.start;
        }
    } else {
        // targetMode === "airplane"
        if (curSeg === "tricopterLoop") {
            // Continue smoothly from current frame in 0..1s through 1..2s into 2..3s.
            this._animSegment = "triToAirplane";
            this._animStart = t;
            this._animEnd = Y3_ANIM_SEGMENTS.triToAirplane.end;
        } else if (curSeg === "airplaneToTri") {
            if (t <= 3) {
                // Tilt has not started yet; settle back into airplane loop without jumping.
                this._animSegment = "airplaneLoop";
                this._animStart = Y3_ANIM_SEGMENTS.airplaneLoop.start;
                this._animEnd = Y3_ANIM_SEGMENTS.airplaneLoop.end;
            } else {
                // Mirror midpoint across the tilt curve (3..4s <-> 1..2s) so tilt angle stays continuous.
                this._animSegment = "triToAirplane";
                this._animTime = 5 - t;
                this._animStart = this._animTime;
                this._animEnd = Y3_ANIM_SEGMENTS.triToAirplane.end;
            }
        } else {
            const seg = Y3_ANIM_SEGMENTS.triToAirplane;
            this._animSegment = "triToAirplane";
            this._animStart = seg.start;
            this._animEnd = seg.end;
            this._animTime = seg.start;
        }
    }

    this._applyAnimationTime();
    this._startAnimationLoop();
};

Model.prototype._applyAnimationTime = function () {
    if (!this._animMixer || !this._animAction) {
        return;
    }
    this._animAction.time = this._animTime;
    this._animMixer.update(0);
};

Model.prototype._advanceAnimation = function (deltaSeconds) {
    if (!this._animMixer || !this._animAction || !this._animSegment) {
        return;
    }

    const segDef = Y3_ANIM_SEGMENTS[this._animSegment];
    if (!segDef) {
        return;
    }

    const delta = Math.max(0, Math.min(deltaSeconds, 0.1));
    let nextTime = this._animTime + delta;

    if (nextTime >= this._animEnd) {
        if (segDef.loop) {
            const span = this._animEnd - this._animStart;
            nextTime = span > 0 ? this._animStart + ((nextTime - this._animStart) % span) : this._animStart;
        } else {
            const overshoot = nextTime - this._animEnd;
            const nextKey = segDef.next;
            const nextSeg = Y3_ANIM_SEGMENTS[nextKey];
            const nextSpan = nextSeg.end - nextSeg.start;
            this._animSegment = nextKey;
            this._animStart = nextSeg.start;
            this._animEnd = nextSeg.end;
            nextTime = nextSpan > 0 ? nextSeg.start + (overshoot % nextSpan) : nextSeg.start;
        }
    }

    this._animTime = nextTime;
    this._applyAnimationTime();
};

Model.prototype._startAnimationLoop = function () {
    if (this._disposed || this._animFrameId !== null || typeof globalThis.requestAnimationFrame !== "function") {
        return;
    }

    this._animLastTimestamp = null;
    const tick = (timestamp) => {
        if (this._disposed || !this._animMixer) {
            this._animFrameId = null;
            return;
        }

        const delta = this._animLastTimestamp === null ? 0 : (timestamp - this._animLastTimestamp) / 1000;
        this._animLastTimestamp = timestamp;

        if (delta > 0) {
            this._advanceAnimation(delta);
            this.render();
        }

        this._animFrameId = globalThis.requestAnimationFrame(tick);
    };

    this._animFrameId = globalThis.requestAnimationFrame(tick);
};

Model.prototype._stopAnimationLoop = function () {
    if (this._animFrameId !== null && typeof globalThis.cancelAnimationFrame === "function") {
        globalThis.cancelAnimationFrame(this._animFrameId);
    }
    this._animFrameId = null;
    this._animLastTimestamp = null;
};

Model.prototype._disposeAnimation = function () {
    if (this._animMixer) {
        this._animMixer.stopAllAction();
        if (this._animRoot) {
            this._animMixer.uncacheRoot(this._animRoot);
        }
    }
    this._animMixer = null;
    this._animAction = null;
    this._animRoot = null;
    this._animSegment = null;
    this._animStart = 0;
    this._animEnd = 0;
    this._animTime = 0;
};

Model.prototype.loadGLTF = function (model_file, callback) {
    const loader = new GLTFLoader();
    let dracoLoader = null;
    if (model_file === Y3_MODEL_FILE) {
        dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath("./resources/draco/");
        loader.setDRACOLoader(dracoLoader);
    }

    const cleanupDraco = () => {
        if (dracoLoader) {
            dracoLoader.dispose();
            dracoLoader = null;
        }
    };

    loader.load(
        getModelPath(model_file),
        (gltf) => {
            cleanupDraco();
            let model = gltf.scene;
            if (model_file === Y3_MODEL_FILE) {
                // y3vtol.glb has +X nose and +Z right wing; rotate so nose points -Z and right wing points +X.
                const pivot = new THREE.Group();
                gltf.scene.rotation.y = Math.PI / 2;
                pivot.add(gltf.scene);
                model = pivot;
            }
            const scale = this._modelScale ?? MODEL_SCALE;
            model.scale.set(scale, scale, scale);
            callback(model, gltf);
        },
        (progress) => {
            // Optional: Handle loading progress
            if (progress.total > 0) {
                const pct = Math.round((progress.loaded / progress.total) * 100);
                if (pct !== this._lastPct) {
                    // throttle identical values
                    this._lastPct = pct;
                    console.log(`Loading progress: ${progress.loaded}/${progress.total} (${pct}%)`);
                }
            } else {
                console.log(`Loading progress: ${progress.loaded} bytes`);
            }
        },
        (error) => {
            cleanupDraco();
            console.error("Error loading model:", error);
            // Fallback to a default model or show error to user
            callback(null);
        },
    );
};

Model.prototype.optimizeGeometry = function (geometry) {
    if (!this.useWebGLRenderer) {
        this.optimizeGeometryForCanvas(geometry);
    }
};

Model.prototype.createModel = function (geometry, materials) {
    const model = new THREE.Mesh(geometry, materials);
    const scale = this._modelScale ?? MODEL_SCALE;
    model.scale.set(scale, scale, scale);
    return model;
};

Model.prototype.optimizeGeometryForCanvas = function (geometry) {
    // Aggressive geometry optimizations for Canvas renderer
    geometry.mergeVertices();

    const tolerance = this.detailTolerance; // Use the configurable tolerance
    const vertexMap = {};
    const uniqueVertices = [];
    const updatedFaces = [];

    geometry.vertices.forEach((vertex) => {
        // Round coordinates with configurable tolerance
        const key = [
            Math.round(vertex.x * tolerance) / tolerance,
            Math.round(vertex.y * tolerance) / tolerance,
            Math.round(vertex.z * tolerance) / tolerance,
        ].join(",");

        if (vertexMap[key] === undefined) {
            vertexMap[key] = uniqueVertices.length;
            uniqueVertices.push(vertex);
        }
    });

    // Update faces to use new vertex indices
    geometry.faces.forEach((face) => {
        const v1 = geometry.vertices[face.a];
        const v2 = geometry.vertices[face.b];
        const v3 = geometry.vertices[face.c];

        const key1 = [
            Math.round(v1.x * tolerance) / tolerance,
            Math.round(v1.y * tolerance) / tolerance,
            Math.round(v1.z * tolerance) / tolerance,
        ].join(",");
        const key2 = [
            Math.round(v2.x * tolerance) / tolerance,
            Math.round(v2.y * tolerance) / tolerance,
            Math.round(v2.z * tolerance) / tolerance,
        ].join(",");
        const key3 = [
            Math.round(v3.x * tolerance) / tolerance,
            Math.round(v3.y * tolerance) / tolerance,
            Math.round(v3.z * tolerance) / tolerance,
        ].join(",");

        // Only keep faces that have three different vertices
        if (
            vertexMap[key1] !== vertexMap[key2] &&
            vertexMap[key2] !== vertexMap[key3] &&
            vertexMap[key1] !== vertexMap[key3]
        ) {
            const newFace = face.clone();
            newFace.a = vertexMap[key1];
            newFace.b = vertexMap[key2];
            newFace.c = vertexMap[key3];
            updatedFaces.push(newFace);
        }
    });

    // Update geometry with simplified data
    geometry.vertices = uniqueVertices;
    geometry.faces = updatedFaces;

    geometry.computeBoundingSphere();
    geometry.computeFaceNormals();
};

Model.prototype.canUseWebGLRenderer = function () {
    // webgl capability detector
    // it would seem the webgl "enabling" through advanced settings will be ignored in the future
    // and webgl will be supported if gpu supports it by default (canary 40.0.2175.0), keep an eye on this one
    const detector_canvas = document.createElement("canvas");
    const isWebGLSupported =
        window.WebGLRenderingContext &&
        (detector_canvas.getContext("webgl") || detector_canvas.getContext("experimental-webgl"));
    const { useLegacyRenderingModel } = getConfig("useLegacyRenderingModel");
    return isWebGLSupported && !useLegacyRenderingModel;
};

Model.prototype.rotateTo = function (x, y, z) {
    this._rotation = { x, y, z };

    if (!this.model) {
        return;
    }

    this.applyRotation();
    this.render();
};

Model.prototype.applyRotation = function () {
    if (!this.model) {
        return;
    }

    this.model.rotation.x = this._rotation.x;
    this.modelWrapper.rotation.y = this._rotation.y;
    this.model.rotation.z = this._rotation.z;
};

Model.prototype.rotateBy = function (x, y, z) {
    if (!this.model) {
        return;
    }

    this.model.rotateX(x);
    this.model.rotateY(y);
    this.model.rotateZ(z);

    this.render();
};

Model.prototype.render = function () {
    if (!this.model) {
        return;
    }

    if (!this.useWebGLRenderer) {
        this.applyCullingOptimizations();
    }

    this.updateMatrices();
    this.performRender();
};

Model.prototype.applyCullingOptimizations = function () {
    const modelForward = new THREE.Vector3(0, 0, 1);
    modelForward.applyQuaternion(this.model.quaternion);
    const dot = modelForward.dot(new THREE.Vector3(0, 0, 1));
    const cullBackFaces = dot > 0;

    if (this.model.material) {
        this.model.material.side = cullBackFaces ? THREE.FrontSide : THREE.DoubleSide;
    }
};

Model.prototype.updateMatrices = function () {
    this.model.updateMatrix();
    this.model.updateMatrixWorld();
    this.modelWrapper.updateMatrix();
    this.modelWrapper.updateMatrixWorld();
};

Model.prototype.performRender = function () {
    this.renderer.render(this.scene, this.camera);
};

Model.prototype._getCameraDistance = function (aspect) {
    const baseDistance = 125;
    if (!Number.isFinite(aspect) || aspect <= 0 || aspect >= 1) {
        return baseDistance;
    }
    return baseDistance / aspect;
};

// handle canvas resize
Model.prototype.resize = function () {
    const { width, height } = getContentBoxSize(this.wrapper);
    if (width <= 0 || height <= 0) {
        return;
    }
    const aspect = width / height;
    this.renderer.setSize(width, height);
    this.camera.aspect = aspect;
    this.camera.position.z = this._getCameraDistance(aspect);
    this.camera.updateProjectionMatrix();

    this.render();
};

Model.prototype.dispose = function () {
    this._disposed = true;
    this._loadToken += 1;
    this._stopAnimationLoop();
    this._disposeAnimation();

    if (this.model) {
        this.modelWrapper.remove(this.model);
        disposeObject(this.model);
        this.model = null;
    }

    if (this.renderer) {
        if (this.renderer.forceContextLoss) {
            this.renderer.forceContextLoss();
        }
        if (this.renderer.dispose) {
            this.renderer.dispose();
        }
        this.renderer = null;
    }
};

Model.prototype.applyCanvasRendererOptimizations = function () {
    // Scene optimizations
    this.scene.autoUpdate = true;

    // Camera optimizations
    this.camera.matrixAutoUpdate = false;
    this.camera.updateMatrix();
    this.camera.updateMatrixWorld();

    // Model and wrapper optimizations
    if (this.model) {
        this.model.matrixAutoUpdate = false;
        this.model.frustumCulled = false;
        this.model.renderOrder = 0;
    }

    this.modelWrapper.matrixAutoUpdate = false;
    this.modelWrapper.updateMatrix();
    this.modelWrapper.updateMatrixWorld();

    // Light optimizations
    this.scene.children.forEach((child) => {
        if (child.isLight) {
            child.matrixAutoUpdate = false;
            child.updateMatrix();
        }
    });
};

export default Model;
