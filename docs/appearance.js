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

let wave;
function clearWave() {
  wave?.remove();
  wave = null;
  root.classList.remove("switching-mode");
}

function switchMode(event) {
  const mode = root.dataset.mode === "light" ? "dark" : "light";
  const rect = event.currentTarget.getBoundingClientRect();
  clearWave();
  renderMode(mode);
  try { localStorage.setItem(preferenceKey, JSON.stringify({mode})); } catch {}
  if (!Element.prototype.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // Снимок всей страницы блокирует следующие нажатия до конца перехода.
  // Круг рисуем отдельно, оставляя все кнопки доступными.
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const ripple = document.createElement("span");
  ripple.className = "mode-ripple";
  ripple.setAttribute("aria-hidden", "true");
  ripple.style.left = x + "px";
  ripple.style.top = y + "px";
  wave = ripple;
  document.body.append(ripple);
  root.classList.add("switching-mode");
  const animation = ripple.animate([
    { transform: "scale(.12)", opacity: .2 },
    { transform: "scale(" + reach / 120 + ")", opacity: 0 },
  ], { duration: 320, easing: "cubic-bezier(.22,.62,.3,1)" });
  animation.onfinish = animation.oncancel = () => {
    if (wave === ripple) clearWave();
  };
}

window.addEventListener("pagehide", clearWave);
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
