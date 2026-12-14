"use strict";

const preferenceKey = "snoww.project-presentation.v1";
const root = document.documentElement;

function storedMode() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    return saved?.mode === "light" ? "light" : "dark";
  } catch {
    return root.dataset.mode;
  }
}

function renderMode(mode) {
  const light = mode === "light";
  root.dataset.mode = mode;
  document.querySelector('meta[name="theme-color"]').content = light ? "#f1f0ed" : "#151515";
  const button = document.querySelector(".mode-switch");
  if (button) {
    button.setAttribute("aria-checked", String(light));
    button.title = light ? "Включить тёмную тему" : "Включить светлую тему";
  }
}

let modeChange;
function clearModeChange() {
  modeChange = null;
  root.classList.remove("switching-mode");
  root.style.removeProperty("--mode-origin");
  root.style.removeProperty("--mode-radius");
}

function switchMode(event) {
  const mode = (modeChange?.mode ?? root.dataset.mode) === "light" ? "dark" : "light";
  const apply = () => {
    renderMode(mode);
    try { localStorage.setItem(preferenceKey, JSON.stringify({mode})); } catch {}
  };
  const visibleSecret = document.querySelector('#password-value:not([hidden]), #entry-password[type="text"]');
  if (modeChange) {
    // Учитываем повторный клик даже до первого кадра кругового перехода.
    modeChange.transition.skipTransition();
    clearModeChange();
    apply();
    return;
  }
  if (!document.startViewTransition || visibleSecret || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    apply();
    return;
  }
  const rect = event.currentTarget.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.style.setProperty("--mode-origin", x + "px " + y + "px");
  root.style.setProperty("--mode-radius", Math.ceil(reach) + "px");
  root.classList.add("switching-mode");
  const transition = document.startViewTransition(() => {
    if (modeChange?.transition === transition) apply();
  });
  modeChange = { mode, transition };
  transition.finished.finally(() => {
    if (modeChange?.transition === transition) clearModeChange();
  });
}

renderMode(storedMode());
document.addEventListener("DOMContentLoaded", () => {
  renderMode(root.dataset.mode);
  document.querySelector(".mode-switch")?.addEventListener("click", switchMode);
});
window.addEventListener("pageshow", () => renderMode(storedMode()));
// Never carry an open vault or its editor into the next page's transition.
for (const event of ["pageswap", "pagereveal"]) {
  window.addEventListener(event, ({viewTransition}) => {
    if (document.body?.hasAttribute("data-unlocked")) viewTransition?.skipTransition();
  });
}
window.addEventListener("storage", event => {
  if (event.key === preferenceKey || event.key === null) renderMode(storedMode());
});
