/* 页面流程：信封 → 生日圣诞树 → 散开 / 聚合 */
(function () {
  const veil = document.getElementById("veil");
  const envelopeScene = document.getElementById("envelope-scene");
  const treeScene = document.getElementById("tree-scene");
  const loadingEl = document.getElementById("loading");
  const errorBox = document.getElementById("error-box");
  const btnGather = document.getElementById("btn-gather");
  const btnScatter = document.getElementById("btn-scatter");
  const btnLetter = document.getElementById("btn-letter");
  const treeHint = document.getElementById("tree-hint");
  const canvas = document.getElementById("webgl");
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxClose = document.getElementById("lightbox-close");
  const gate = document.getElementById("gate");
  const gateForm = document.getElementById("gate-form");
  const gateInput = document.getElementById("gate-input");
  const gateError = document.getElementById("gate-error");

  let entered = false;
  let entering = false;
  let hintTimer = null;

  function lightboxOpen() {
    return !lightbox.classList.contains("hidden");
  }

  function treeSettled() {
    return TREE.settled;
  }

  function openLightbox(source) {
    if (!source) return;
    const thumb = TREE.thumbFor(source);
    lightboxImg.dataset.source = source;
    lightbox.classList.remove("hidden");
    if (thumb) {
      Secure.objectURL(thumb)
        .then((url) => {
          if (!lightboxOpen() || lightboxImg.dataset.source !== source) return;
          lightboxImg.src = url;
        })
        .catch(() => {});
    }
    Secure.objectURL(source)
      .then((url) => {
        if (!lightboxOpen() || lightboxImg.dataset.source !== source) return;
        lightboxImg.src = url;
      })
      .catch(() => {});
  }

  function closeLightbox() {
    lightbox.classList.add("hidden");
    lightboxImg.removeAttribute("src");
    delete lightboxImg.dataset.source;
  }

  window.Lightbox = { open: openLightbox, close: closeLightbox, isOpen: lightboxOpen };

  const bgm = document.getElementById("bgm");
  const musicButtons = [
    document.getElementById("btn-music"),
    document.getElementById("btn-music-envelope"),
  ];
  const MUSIC_VOLUME = 0.5;
  const UNLOCK_EVENTS = ["pointerdown", "touchstart", "touchend", "keydown", "click"];
  const DEFAULT_HINT = "Open palm to unfold · Fist to gather · Wave to spin · Two fingers spread for the centre photo";
  let fadeTimer = 0;

  function paintMusic() {
    const playing = !bgm.paused;
    musicButtons.forEach((button) => {
      button.classList.toggle("active", playing);
      button.classList.toggle("off", !playing);
      button.setAttribute("aria-pressed", playing ? "true" : "false");
    });
  }

  function fadeVolume(to, ms) {
    window.clearInterval(fadeTimer);
    const from = bgm.volume;
    const start = performance.now();
    fadeTimer = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - start) / ms);
      bgm.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k >= 1) window.clearInterval(fadeTimer);
    }, 40);
  }

  let audioURL = null;
  let audioTask = null;

  function prepareAudio() {
    if (!audioTask) {
      audioTask = Secure.objectURL("audio/theme.mp3")
        .then((url) => {
          audioURL = url;
          return url;
        })
        .catch((err) => {
          audioTask = null;
          throw err;
        });
    }
    return audioTask;
  }

  function startMusic() {
    if (!audioURL) {
      prepareAudio().then(startMusic).catch(() => {});
      return;
    }
    if (bgm.getAttribute("src") !== audioURL) {
      bgm.setAttribute("src", audioURL);
      bgm.load();
    }
    if (!bgm.paused) return;
    bgm.volume = 0;
    bgm.play().then(() => {
      fadeVolume(MUSIC_VOLUME, 2600);
      paintMusic();
      UNLOCK_EVENTS.forEach((type) => window.removeEventListener(type, startMusic, true));
    }).catch(() => {
      bgm.volume = MUSIC_VOLUME;
      paintMusic();
    });
  }

  function stopMusic() {
    if (bgm.paused) return;
    window.clearInterval(fadeTimer);
    bgm.pause();
    bgm.volume = MUSIC_VOLUME;
    paintMusic();
  }

  function toggleMusic() {
    if (bgm.paused) startMusic();
    else stopMusic();
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove("hidden");
    loadingEl.classList.add("done");
  }

  function updateButtons() {
    const scattered = TREE.scattered;
    btnGather.classList.toggle("active", !scattered);
    btnScatter.classList.toggle("active", scattered);
  }

  async function loadTree() {
    const sources = await Customize.getPhotoSources();
    const urls = await Promise.all(sources.map((src) => Secure.objectURL(src)));
    const textures = await TREE.load(urls);
    TREE.build(textures, sources);
  }

  async function prepareTree() {
    const sources = await Customize.getPhotoSources();
    TREE.build(sources.map(() => null), sources);
    const thumbs = sources.map((src, index) => {
      const thumb = TREE.thumbFor(src);
      if (!thumb) return null;
      return Secure.objectURL(thumb)
        .then((url) => TREE.loadOne(url))
        .then((tex) => TREE.setPhotoTexture(index, tex))
        .catch(() => null);
    });
    Promise.all(thumbs).then(() => {
      Gesture.prefetch();
      sources.forEach((src, index) => {
        Secure.objectURL(src)
          .then((url) => TREE.loadOne(url))
          .then((tex) => TREE.setPhotoTexture(index, tex))
          .catch(() => showError("This photo could not be loaded:\n" + src));
      });
    });
  }

  let loadPromise = null;

  function startLoading() {
    if (!loadPromise) {
      loadPromise = prepareTree();
      loadPromise.catch(() => {});
    }
    return loadPromise;
  }

  async function refreshTree() {
    try {
      await loadTree();
      TREE.setVisible(entered);
      if (entered) {
        TREE.assemble();
        updateButtons();
      }
    } catch (err) {
      showError(err.message);
    }
  }

  function enterTree() {
    if (entering || entered) return;
    entering = true;
    veil.classList.add("show");
    loadingEl.classList.remove("done");
    errorBox.classList.add("hidden");

    window.setTimeout(async () => {
      try {
        await startLoading();
      } catch (err) {
        envelopeScene.classList.add("hidden");
        treeScene.classList.remove("hidden");
        showError(err.message);
        veil.classList.remove("show");
        entering = false;
        return;
      }

      envelopeScene.classList.add("hidden");
      treeScene.classList.remove("hidden");
      TREE.setVisible(true);
      TREE.assemble();
      updateButtons();
      entered = true;
      entering = false;

      applyGestureHint();

      window.setTimeout(() => {
        loadingEl.classList.add("done");
        veil.classList.remove("show");
      }, 900);
    }, 700);
  }

  function backToLetter() {
    if (!entered) return;
    entered = false;
    veil.classList.add("show");
    window.setTimeout(() => {
      TREE.setVisible(false);
      TREE.setScattered(false);
      treeScene.classList.add("hidden");
      envelopeScene.classList.remove("hidden");
      Envelope.reset();
      treeHint.classList.remove("gone");
      window.clearTimeout(hintTimer);
      window.setTimeout(() => veil.classList.remove("show"), 120);
    }, 700);
  }

  function toggleTree() {
    if (!entered) return;
    TREE.toggle();
    updateButtons();
  }

  function setScattered(value) {
    if (!entered || Customize.isModalOpen()) return;
    TREE.setScattered(value);
    updateButtons();
  }

  function showGestureHint(text, hold) {
    treeHint.textContent = text;
    treeHint.classList.remove("gone");
    window.clearTimeout(hintTimer);
    if (!hold) {
      hintTimer = window.setTimeout(() => {
        treeHint.textContent = DEFAULT_HINT;
        treeHint.classList.add("gone");
      }, 6000);
    }
  }

  function applyGestureHint() {
    if (Gesture.state === "starting") {
      showGestureHint("Camera ready · loading hand tracking…", true);
    } else if (Gesture.state === "error") {
      showGestureHint(Gesture.message, true);
    } else {
      showGestureHint(DEFAULT_HINT, false);
    }
  }

  async function unlockAlbum(event) {
    event.preventDefault();
    const password = gateInput.value;
    if (!password) return;
    gateError.textContent = "";
    gateInput.disabled = true;
    try {
      const ok = await Secure.unlock(password);
      if (!ok) {
        gateError.textContent = "Wrong password";
        return;
      }
      gate.classList.add("hidden");
      gateInput.value = "";
      startLoading();
      startMusic();
      Gesture.prefetch();
    } catch (err) {
      gateError.textContent = "Could not verify the password · check the connection";
      console.error(err);
    } finally {
      gateInput.disabled = false;
      if (!gate.classList.contains("hidden")) gateInput.focus();
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    Customize.init({ onPhotosChanged: refreshTree });
    gateForm.addEventListener("submit", unlockAlbum);
    gateInput.focus();
    APP.init();
    Envelope.init(enterTree, () => {
      startMusic();
      Gesture.start();
    });

    musicButtons.forEach((button) => {
      button.addEventListener("click", toggleMusic);
    });
    bgm.addEventListener("play", paintMusic);
    bgm.addEventListener("pause", paintMusic);
    bgm.volume = MUSIC_VOLUME;
    paintMusic();

    UNLOCK_EVENTS.forEach((type) => {
      window.addEventListener(type, startMusic, { capture: true, passive: true });
    });

    Gesture.init({
      onStatus: (stateName, text, hold) => {
        if (stateName === "ready") showGestureHint(DEFAULT_HINT, false);
        else if (text) showGestureHint(text, hold);
      },
      onOpen: () => setScattered(true),
      onFist: () => setScattered(false),
      onSwipe: (dir) => {
        if (Customize.isModalOpen() || !TREE.scattered) return;
        TREE.impulseSpin(dir);
      },
      onZoom: () => {
        if (Customize.isModalOpen() || !TREE.scattered || !treeSettled() || lightboxOpen()) return;
        const source = TREE.pickCenter();
        if (source) openLightbox(source);
      },
      onPinch: (nx, ny) => {
        if (Customize.isModalOpen() || !TREE.scattered || !treeSettled()) return;
        if (lightboxOpen()) {
          closeLightbox();
          return;
        }
        const x = nx * window.innerWidth;
        const y = ny * window.innerHeight;
        const source = TREE.pick(x, y) || TREE.pickNear(x, y);
        if (source) openLightbox(source);
      },
    });

    btnGather.addEventListener("click", () => setScattered(false));
    btnScatter.addEventListener("click", () => setScattered(true));
    btnLetter.addEventListener("click", backToLetter);
    canvas.addEventListener("click", (event) => {
      if (Customize.isModalOpen() || lightboxOpen() || !treeSettled()) return;
      const source = TREE.pick(event.clientX, event.clientY);
      if (source) {
        openLightbox(source);
        return;
      }
      toggleTree();
    });

    lightbox.addEventListener("click", closeLightbox);
    lightboxClose.addEventListener("click", closeLightbox);
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && lightboxOpen()) {
        event.stopImmediatePropagation();
        closeLightbox();
      }
    }, true);
    window.addEventListener("photo:open", (event) => {
      openLightbox(event.detail ? event.detail.src : null);
    });
  });
})();
