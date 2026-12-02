/* 信封场景：火漆章、开信、信纸露出 */
const Envelope = (() => {
  let sceneEl = null;
  let envEl = null;
  let letterEl = null;
  let hintEl = null;
  let sealEl = null;
  let opened = false;
  let departed = false;
  let onEnter = () => {};
  let onOpen = () => {};

  function init(callback, openCallback) {
    onEnter = callback || onEnter;
    onOpen = openCallback || onOpen;
    sceneEl = document.getElementById("envelope-scene");
    envEl = document.getElementById("envelope");
    letterEl = document.getElementById("letter");
    hintEl = document.getElementById("envelope-hint");
    sealEl = document.getElementById("seal");

    sealEl.addEventListener("click", open);
    sealEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
    letterEl.addEventListener("click", enter);
    letterEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        enter();
      }
    });
    hintEl.addEventListener("click", () => {
      if (opened) enter();
    });

    window.addEventListener("resize", fitLetter);
    document.fonts.ready.then(fitLetter);
    fitLetter();
  }

  function fitLetter() {
    if (!letterEl) return;
    const height = letterEl.offsetHeight;
    if (!height) return;
    const fit = Math.min(1, (window.innerHeight - 64) / height);
    letterEl.style.setProperty("--letter-fit", Math.max(0.36, fit).toFixed(4));
  }

  function open() {
    if (opened) return;
    opened = true;
    onOpen();
    envEl.classList.add("open");
    window.setTimeout(() => {
      sceneEl.classList.add("letter-out");
      hintEl.textContent = "Click the letter to step inside";
      hintEl.classList.add("swap");
      fitLetter();
    }, 540);
  }

  function enter() {
    if (!opened || departed) return;
    departed = true;
    onEnter();
  }

  function reset() {
    opened = false;
    departed = false;
    envEl.classList.remove("open");
    sceneEl.classList.remove("letter-out");
    hintEl.textContent = "Break the seal";
    hintEl.classList.remove("swap");
  }

  return { init, reset, enter, fitLetter, get opened() { return opened; } };
})();
