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

renderMode(storedMode());
document.addEventListener("DOMContentLoaded", () => {
  renderMode(root.dataset.mode);
  document.querySelector(".mode-switch")?.addEventListener("click", () => {
    const mode = root.dataset.mode === "light" ? "dark" : "light";
    renderMode(mode);
    try { localStorage.setItem(preferenceKey, JSON.stringify({mode})); } catch {}
  });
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
