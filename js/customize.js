/* 文字编辑与照片上传：配置保存在 localStorage，照片保存在 IndexedDB */
const Customize = (() => {
  const DB_NAME = "birthday-tree";
  const STORE = "photos";
  const MAX_EDGE = 1600;
  const JPEG_QUALITY = 0.9;

  let dbPromise = null;
  let uploads = [];
  let urlById = new Map();
  let els = {};
  let onPhotosChanged = () => {};
  let busy = false;

  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  function requestResult(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function store(mode) {
    const db = await openDb();
    return db.transaction(STORE, mode).objectStore(STORE);
  }

  async function readUploads() {
    const s = await store("readonly");
    const list = await requestResult(s.getAll());
    list.sort((a, b) => a.id - b.id);
    uploads = list;
    syncUrls();
  }

  function syncUrls() {
    for (const [id, url] of urlById) {
      if (!uploads.some((item) => item.id === id)) {
        URL.revokeObjectURL(url);
        urlById.delete(id);
      }
    }
    uploads.forEach((item) => {
      if (!urlById.has(item.id)) urlById.set(item.id, URL.createObjectURL(item.blob));
    });
  }

  async function getPhotoSources() {
    await readUploads();
    if (!uploads.length) return window.PHOTOS.slice();
    return uploads.map((item) => urlById.get(item.id));
  }

  function applyCopy(cfg) {
    document.getElementById("hero-date").textContent = cfg.dateLabel;
    document.getElementById("hero-title-en").textContent = cfg.titleEn;
    document.getElementById("hero-name").textContent = cfg.recipient + ".";
    document.getElementById("hero-sub-en").textContent = cfg.subtitleEn;
    document.getElementById("letter-to").textContent = cfg.letter.to;

    const body = document.getElementById("letter-body");
    body.innerHTML = "";
    cfg.letter.paragraphs.forEach((text) => {
      const p = document.createElement("p");
      p.textContent = text;
      body.appendChild(p);
    });
    document.getElementById("letter-sign").textContent = cfg.letter.sign;
  }

  async function shrinkToJpeg(file) {
    const bitmap = await createImageBitmap(file);
    const ratio = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * ratio));
    const height = Math.max(1, Math.round(bitmap.height * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) throw new Error("The photo could not be compressed: " + file.name);
    return blob;
  }

  async function addFiles(fileList) {
    if (busy) return;
    const files = Array.from(fileList);
    if (!files.length) return;
    busy = true;
    els.photoNote.classList.remove("error");
    els.photoNote.textContent = "Preparing your photos…";
    try {
      const prepared = [];
      for (const file of files) {
        prepared.push({ blob: await shrinkToJpeg(file), name: file.name, addedAt: Date.now() });
      }
      const s = await store("readwrite");
      await Promise.all(prepared.map((item) => requestResult(s.add(item))));
      await readUploads();
      await renderGrid();
      await onPhotosChanged();
      els.photoNote.textContent = "Added " + prepared.length + " photo(s). The tree is being rearranged.";
    } catch (err) {
      els.photoNote.classList.add("error");
      els.photoNote.textContent = "Could not process the photo: " + (err && err.message ? err.message : String(err));
    } finally {
      busy = false;
      els.photoInput.value = "";
    }
  }

  async function removeUpload(id) {
    if (busy) return;
    busy = true;
    try {
      const s = await store("readwrite");
      await requestResult(s.delete(id));
      await readUploads();
      await renderGrid();
      await onPhotosChanged();
    } finally {
      busy = false;
    }
  }

  async function clearUploads() {
    if (busy || !uploads.length) return;
    if (!window.confirm("Remove every uploaded photo and go back to the sample photos?")) return;
    busy = true;
    try {
      const s = await store("readwrite");
      await requestResult(s.clear());
      await readUploads();
      await renderGrid();
      await onPhotosChanged();
    } finally {
      busy = false;
    }
  }

  async function renderGrid() {
    els.photoGrid.innerHTML = "";
    uploads.forEach((item) => {
      const cell = document.createElement("figure");
      const img = document.createElement("img");
      img.src = urlById.get(item.id);
      img.alt = item.name;
      img.addEventListener("click", () => {
        window.dispatchEvent(new CustomEvent("photo:open", { detail: { src: img.src } }));
      });
      const del = document.createElement("button");
      del.type = "button";
      del.className = "photo-del";
      del.textContent = "×";
      del.setAttribute("aria-label", "Remove this photo");
      del.addEventListener("click", () => removeUpload(item.id));
      cell.append(img, del);
      els.photoGrid.append(cell);
    });
    els.photoNote.classList.remove("error");
    els.photoNote.textContent = uploads.length
      ? uploads.length + " photo(s) on the tree."
      : "Showing the built-in sample photos. Add yours to replace them.";
  }

  function openCopy() {
    const cfg = window.ALBUM_CONFIG;
    els.name.value = cfg.recipient;
    els.date.value = cfg.dateLabel;
    els.title.value = cfg.titleEn;
    els.subEn.value = cfg.subtitleEn;
    els.letterTo.value = cfg.letter.to;
    els.letterBody.value = cfg.letter.paragraphs.join("\n");
    els.letterSign.value = cfg.letter.sign;
    els.saveNote.textContent = "";
    els.copyModal.classList.remove("hidden");
  }

  function saveCopy() {
    const recipient = els.name.value.trim();
    if (!recipient) {
      els.saveNote.textContent = "Please enter a name";
      return;
    }
    const next = {
      recipient,
      dateLabel: els.date.value.trim(),
      titleEn: els.title.value.trim(),
      subtitleEn: els.subEn.value.trim(),
      letter: {
        to: els.letterTo.value.trim(),
        paragraphs: els.letterBody.value
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean),
        sign: els.letterSign.value.trim(),
      },
    };
    window.ALBUM_SAVE_COPY(next);
    window.ALBUM_CONFIG = next;
    applyCopy(next);
    Envelope.fitLetter();
    els.saveNote.textContent = "Saved";
    window.setTimeout(() => {
      els.saveNote.textContent = "";
    }, 1600);
  }

  function openPhotos() {
    els.photoModal.classList.remove("hidden");
    readUploads().then(renderGrid);
  }

  function closeModals() {
    els.copyModal.classList.add("hidden");
    els.photoModal.classList.add("hidden");
  }

  function isModalOpen() {
    return !els.copyModal.classList.contains("hidden") || !els.photoModal.classList.contains("hidden");
  }

  function init(options) {
    onPhotosChanged = options.onPhotosChanged || onPhotosChanged;
    els.copyModal = document.getElementById("copy-modal");
    els.photoModal = document.getElementById("photo-modal");
    els.name = document.getElementById("edit-name");
    els.date = document.getElementById("edit-date");
    els.title = document.getElementById("edit-title");
    els.subEn = document.getElementById("edit-sub-en");
    els.letterTo = document.getElementById("edit-letter-to");
    els.letterBody = document.getElementById("edit-letter-body");
    els.letterSign = document.getElementById("edit-letter-sign");
    els.saveNote = document.getElementById("save-note");
    els.btnSave = document.getElementById("btn-save-copy");
    els.photoGrid = document.getElementById("photo-grid");
    els.photoNote = document.getElementById("photo-note");
    els.photoInput = document.getElementById("photo-input");
    els.btnClear = document.getElementById("btn-clear-photos");

    document.getElementById("btn-edit").addEventListener("click", openCopy);
    document.getElementById("btn-edit-envelope").addEventListener("click", openCopy);
    document.getElementById("btn-photos").addEventListener("click", openPhotos);
    els.btnSave.addEventListener("click", saveCopy);
    els.photoInput.addEventListener("change", (e) => addFiles(e.target.files));
    els.btnClear.addEventListener("click", clearUploads);

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", closeModals);
    });
    [els.copyModal, els.photoModal].forEach((modal) => {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeModals();
      });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isModalOpen()) closeModals();
    });

    applyCopy(window.ALBUM_CONFIG);
    readUploads();
  }

  return { init, applyCopy, getPhotoSources, isModalOpen };
})();
