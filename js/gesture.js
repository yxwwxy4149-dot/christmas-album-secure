/* 摄像头手势：张开手掌散开，握拳还原 */
const Gesture = (() => {
  const BUNDLE_URL = "vendor/mediapipe/vision_bundle.mjs";
  const WASM_PATH = "vendor/mediapipe/wasm";
  const MODEL_URL = "vendor/mediapipe/hand_landmarker.task";
  const CDN_VERSION = "0.10.14";
  const CDN_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@" + CDN_VERSION;
  const CDN_BUNDLE = CDN_BASE + "/vision_bundle.mjs";
  const CDN_WASM = CDN_BASE + "/wasm";
  const CDN_MODEL = "https://cdn.jsdelivr.net/gh/yxwwxy4149-dot/christmas-album-secure@main/vendor/mediapipe/hand_landmarker.task";
  const HOLD_FRAMES = 6;
  const COOLDOWN = 1400;
  const PINCH_RATIO = 0.36;
  const PINCH_FRAMES = 4;
  const PINCH_COOLDOWN = 1800;

  let landmarker = null;
  let stream = null;
  let running = false;
  let starting = false;
  let rafId = 0;
  let lastVideoTime = -1;
  let openFrames = 0;
  let fistFrames = 0;
  let pinchFrames = 0;
  let pinchArmed = true;
  let lastActionAt = 0;
  let lastPinchAt = 0;
  let prevPalmX = null;
  let swipeAcc = 0;
  let swipeAt = 0;
  let lastSwipeAt = 0;
  let spreadArmed = false;
  let spreadHold = 0;
  let spreadFrames = 0;
  let lastZoomAt = 0;
  let els = {};
  let callbacks = {};
  let prefetching = null;
  let state = "idle";
  let message = "";

  function setState(next, text, hold) {
    state = next;
    message = text || "";
    if (callbacks.onStatus) callbacks.onStatus(state, message, hold);
  }

  const dist = (a, b) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = (a.z - b.z) * 0.35;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  };

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise((resolve, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
    ]);
  }

  async function fetchBytes(url, ms) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      return await res.arrayBuffer();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function classify(landmarks) {
    const wrist = landmarks[0];
    const chains = [
      [6, 8],
      [10, 12],
      [14, 16],
      [18, 20],
    ];
    let extended = 0;
    chains.forEach(([pip, tip]) => {
      if (dist(landmarks[tip], wrist) > dist(landmarks[pip], wrist) * 1.08) extended += 1;
    });

    if (extended >= 4) return "open";
    if (extended === 0) return "fist";
    return "none";
  }

  function step(landmarks, now) {
    const palmSize = dist(landmarks[0], landmarks[9]) || 1;
    const pinchRatio = dist(landmarks[4], landmarks[8]) / palmSize;
    const pinching = pinchRatio < PINCH_RATIO;
    const state = pinching ? "none" : classify(landmarks);
    const spreadRatio = dist(landmarks[8], landmarks[12]) / palmSize;

    if (pinching) {
      spreadArmed = false;
      spreadHold = 0;
      spreadFrames = 0;
    } else {
      spreadHold = spreadRatio < 0.32 ? spreadHold + 1 : 0;
      if (spreadHold >= 3) spreadArmed = true;
      spreadFrames = spreadArmed && spreadRatio > 0.58 ? spreadFrames + 1 : 0;
      if (spreadFrames >= 2 && now - lastZoomAt > 1500) {
        spreadArmed = false;
        spreadHold = 0;
        spreadFrames = 0;
        lastZoomAt = now;
        if (callbacks.onZoom) callbacks.onZoom();
      }
    }

    if (state === "open") {
      openFrames += 1;
      fistFrames = 0;
    } else if (state === "fist") {
      fistFrames += 1;
      openFrames = 0;
    } else {
      openFrames = 0;
      fistFrames = 0;
    }

    if (!pinching && pinchRatio > 0.5) pinchArmed = true;
    pinchFrames = pinching ? pinchFrames + 1 : 0;

    const palmX = 1 - landmarks[9].x;
    if (prevPalmX !== null) {
      const dx = palmX - prevPalmX;
      if (state !== "open" || now - swipeAt > 160) swipeAcc = 0;
      if (state === "open") {
        if (swipeAcc && Math.sign(dx) !== Math.sign(swipeAcc)) swipeAcc = 0;
        swipeAcc += dx;
        swipeAt = now;
        if (Math.abs(swipeAcc) > 0.1 && now - lastSwipeAt > 420) {
          lastSwipeAt = now;
          const dir = Math.sign(swipeAcc);
          swipeAcc = 0;
          if (callbacks.onSwipe) callbacks.onSwipe(dir);
        }
      }
    }
    prevPalmX = palmX;

    if (pinching && pinchArmed && pinchFrames >= PINCH_FRAMES && now - lastPinchAt > PINCH_COOLDOWN) {
      pinchArmed = false;
      pinchFrames = 0;
      lastPinchAt = now;
      const x = 1 - (landmarks[4].x + landmarks[8].x) / 2;
      const y = (landmarks[4].y + landmarks[8].y) / 2;
      if (callbacks.onPinch) callbacks.onPinch(x, y);
      return;
    }

    if (now - lastActionAt < COOLDOWN) return;

    if (openFrames >= HOLD_FRAMES) {
      openFrames = 0;
      lastActionAt = now;
      callbacks.onOpen();
    } else if (fistFrames >= HOLD_FRAMES) {
      fistFrames = 0;
      lastActionAt = now;
      callbacks.onFist();
    }
  }

  function loop() {
    if (!running) return;
    rafId = requestAnimationFrame(loop);

    const video = els.video;
    if (video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    const now = performance.now();
    const result = landmarker.detectForVideo(video, now);

    if (!result.landmarks || !result.landmarks.length) {
      openFrames = 0;
      fistFrames = 0;
      pinchFrames = 0;
      prevPalmX = null;
      swipeAcc = 0;
      spreadArmed = false;
      spreadHold = 0;
      spreadFrames = 0;
      return;
    }

    step(result.landmarks[0], now);
  }

  function prefetch() {
    if (prefetching) return prefetching;
    const urls = [
      CDN_BUNDLE,
      CDN_WASM + "/vision_wasm_internal.js",
      CDN_WASM + "/vision_wasm_internal.wasm",
      CDN_MODEL,
    ];
    prefetching = urls.reduce(
      (chain, url) => chain.then(() => fetchBytes(url, 60000)),
      Promise.resolve()
    );
    return prefetching;
  }

  async function ensureLandmarker() {
    if (landmarker) return;

    const localBundle = new URL(BUNDLE_URL, document.baseURI).href;
    const localWasm = new URL(WASM_PATH, document.baseURI).href;
    const localModel = new URL(MODEL_URL, document.baseURI).href;

    const modelPromise = fetchBytes(CDN_MODEL, 25000);
    let vision = null;
    try {
      vision = await withTimeout(import(CDN_BUNDLE), 8000);
    } catch {
      vision = null;
    }
    if (!vision) vision = await import(localBundle);

    const remoteModel = await modelPromise;
    const attempts = [];
    if (remoteModel) attempts.push({ wasm: CDN_WASM, model: remoteModel });
    attempts.push({ wasm: localWasm, model: null });

    for (const attempt of attempts) {
      try {
        const fileset = await vision.FilesetResolver.forVisionTasks(attempt.wasm);
        const baseOptions = { delegate: "CPU" };
        if (attempt.model) baseOptions.modelAssetBuffer = new Uint8Array(attempt.model);
        else baseOptions.modelAssetPath = localModel;
        landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions,
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        return;
      } catch {
        landmarker = null;
      }
    }
    throw new Error("Hand tracking could not start");
  }

  async function start() {
    if (running || starting) return;
    starting = true;
    setState("starting", "Opening the camera…", true);

    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      starting = false;
      fail(window.isSecureContext
        ? "Open this page in Safari or Chrome to use hand gestures"
        : "Open this page over HTTPS to use the camera");
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (!starting) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
        return;
      }
      els.video.srcObject = stream;
      await els.video.play();

      setState("starting", "Camera ready · loading hand tracking…", true);
      if (!landmarker) {
        prefetch();
        await ensureLandmarker();
      }
      if (!starting) return;

      running = true;
      starting = false;
      openFrames = 0;
      fistFrames = 0;
      pinchFrames = 0;
      pinchArmed = true;
      prevPalmX = null;
      swipeAcc = 0;
      spreadArmed = false;
      spreadHold = 0;
      spreadFrames = 0;
      lastVideoTime = -1;
      lastActionAt = 0;
      lastPinchAt = 0;
      lastZoomAt = 0;
      lastSwipeAt = 0;
      setState("ready", "", false);
      loop();
    } catch (err) {
      starting = false;
      if (err && err.name === "NotAllowedError") {
        fail("Camera permission was denied · allow the camera, then reload");
      } else if (err && err.name === "NotFoundError") {
        fail("No camera was found on this device");
      } else {
        fail("Hand tracking could not start · check the connection and reload");
      }
    }
  }

  function fail(text) {
    running = false;
    cancelAnimationFrame(rafId);
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    els.video.srcObject = null;
    setState("error", text, true);
    console.error("[Gesture] " + text);
  }

  function stop() {
    running = false;
    starting = false;
    cancelAnimationFrame(rafId);
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    els.video.srcObject = null;
    setState("idle", "", false);
  }

  function init(options) {
    callbacks = options || {};
    els.video = document.getElementById("gesture-video");
  }

  return {
    init,
    start,
    stop,
    prefetch,
    classify,
    step,
    get running() { return running; },
    get state() { return state; },
    get message() { return message; },
  };
})();
