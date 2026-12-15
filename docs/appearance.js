"use strict";

(() => {
  const root = document.documentElement;
  const preference = "snoww.project-presentation.v1";
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let transition;

  function readMode() {
    try {
      return JSON.parse(localStorage.getItem(preference))?.mode === "light" ? "light" : "dark";
    } catch { return root.dataset.mode; }
  }

  function render(mode) {
    const light = mode === "light";
    root.dataset.mode = mode;
    document.querySelector('meta[name="theme-color"]').content = light ? "#edf2f7" : "#080a0d";
    const button = document.querySelector(".mode-switch");
    if (button) {
      button.setAttribute("aria-checked", String(light));
      button.title = light ? "Включить тёмную тему" : "Включить светлую тему";
    }
  }

  function finish() {
    transition?.skipTransition();
    transition = null;
    delete root.dataset.shift;
  }

  function toggle() {
    const mode = readMode() === "light" ? "dark" : "light";
    try { localStorage.setItem(preference, JSON.stringify({mode})); } catch {}
    finish();
    // Never capture an unlocked vault, a confirmation dialog or a visible secret.
    if (motion.matches || !document.startViewTransition ||
        document.querySelector('body[data-unlocked], dialog[open], #auth-password[type="text"]')) {
      root.classList.add("fade-mode");
      render(mode);
      return;
    }
    root.classList.remove("fade-mode");
    root.dataset.shift = "";
    const next = document.startViewTransition(() => {
      if (transition === next) render(mode);
    });
    transition = next;
    next.finished.then(() => { if (transition === next) finish(); });
  }

  function sync() { finish(); render(readMode()); }
  sync();
  document.addEventListener("DOMContentLoaded", () => {
    render(root.dataset.mode);
    document.querySelector(".mode-switch")?.addEventListener("click", toggle);
  });
  window.addEventListener("pageshow", sync);
  window.addEventListener("pagehide", finish);
  for (const event of ["pageswap", "pagereveal"]) {
    window.addEventListener(event, ({viewTransition}) => {
      if (motion.matches || !document.querySelector(".emblem") ||
          document.querySelector('body[data-unlocked], #auth-password[type="text"]')) {
        viewTransition?.skipTransition();
      }
    });
  }
  window.addEventListener("storage", event => {
    if (event.key === preference || event.key === null) sync();
  });
  motion.addEventListener("change", sync);
})();
