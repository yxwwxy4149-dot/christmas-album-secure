/* 受保护资源：密码派生密钥，在浏览器里解密照片与音乐 */
const Secure = (() => {
  const MANIFEST_URL = "secure/manifest.json";
  const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", mp3: "audio/mpeg" };
  const cache = new Map();
  let key = null;
  let manifestPromise = null;

  function fromBase64(text) {
    const raw = atob(text);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  function manifest() {
    if (!manifestPromise) {
      manifestPromise = fetch(MANIFEST_URL, { cache: "no-store" }).then((res) => {
        if (!res.ok) throw new Error("Password check could not be loaded");
        return res.json();
      });
    }
    return manifestPromise;
  }

  async function decryptWith(candidate, payload) {
    const iv = payload.slice(0, 12);
    const body = payload.slice(12);
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv }, candidate, body)
    );
  }

  async function unlock(password) {
    const info = await manifest();
    const base = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    const candidate = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: fromBase64(info.salt), iterations: info.iterations, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    try {
      const plain = await decryptWith(candidate, fromBase64(info.check));
      if (new TextDecoder().decode(plain) !== "christmas-album") return false;
    } catch {
      return false;
    }
    key = candidate;
    return true;
  }

  function mimeFor(path) {
    const ext = path.split(".").pop().toLowerCase();
    return MIME[ext] || "application/octet-stream";
  }

  function objectURL(path) {
    if (path.startsWith("blob:") || path.startsWith("data:")) return Promise.resolve(path);
    if (cache.has(path)) return cache.get(path);
    const task = (async () => {
      if (!key) throw new Error("The album is still locked");
      const res = await fetch("secure/" + path + ".enc");
      if (!res.ok) throw new Error("Media could not be loaded: " + path);
      const plain = await decryptWith(key, new Uint8Array(await res.arrayBuffer()));
      return URL.createObjectURL(new Blob([plain], { type: mimeFor(path) }));
    })();
    cache.set(path, task);
    task.catch(() => cache.delete(path));
    return task;
  }

  return {
    unlock,
    objectURL,
    get unlocked() { return !!key; },
  };
})();
