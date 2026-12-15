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
  syncSwitch(mode);
}

function syncSwitch(mode) {
  const button = document.querySelector(".mode-switch");
  if (!button) return;
  const light = mode === "light";
  button.setAttribute("aria-checked", String(light));
  button.title = light ? "Включить тёмную тему" : "Включить светлую тему";
}

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
let reveal;

function finishReveal() {
  if (!reveal) return;
  const { transition, animation, mode } = reveal;
  reveal = null;
  transition?.skipTransition();
  animation?.cancel();
  renderMode(mode);
  delete root.dataset.reveal;
}

async function revealMode(mode, button) {
  const { left, top, width, height } = button.getBoundingClientRect();
  const x = left + width / 2, y = top + height / 2;
  const w = innerWidth, h = innerHeight;
  const radius = Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h))) + 1;

  // Контур экрана с круглым вырезом. Браузер сам строит промежуточные кадры.
  const frame = `M0 0 H${w} V${h} H0 Z`;
  const cutout = r => {
    const circle = `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
    return `path(evenodd, "${frame} ${circle}")`;
  };

  const current = { mode };
  reveal = current;
  root.dataset.reveal = "capture";
  try {
    current.transition = document.startViewTransition(() => {
      if (reveal !== current) return;
      // Оставляем на экране только снимок старой темы. Под ним все кнопки активны.
      root.dataset.reveal = "open";
      renderMode(mode);
    });
    await current.transition.ready;
    if (reveal !== current) return;
    current.animation = root.animate({clipPath: [cutout(1), cutout(radius)]}, {
      pseudoElement: "::view-transition-old(root)", duration: 460,
      easing: "cubic-bezier(.32,.08,.28,1)", fill: "both",
    });
    await current.animation.finished;
  } catch {
    // Браузер может отменить снимок при навигации или смене размера окна.
  } finally {
    if (reveal === current) finishReveal();
  }
}

function switchMode(event) {
  const mode = (reveal?.mode ?? root.dataset.mode) === "light" ? "dark" : "light";
  try { localStorage.setItem(preferenceKey, JSON.stringify({mode})); } catch {}
  if (reveal) {
    reveal.mode = mode;
    if (reveal.animation?.playState === "running") {
      syncSwitch(mode);
      reveal.animation.reverse();
    } else {
      finishReveal();
    }
    return;
  }
  const visibleSecret = document.querySelector('#password-value:not([hidden]), #editor:not([hidden]) #entry-password[type="text"]');
  const canReveal = !reduceMotion.matches && !visibleSecret && document.startViewTransition &&
    window.KeyframeEffect && "pseudoElement" in KeyframeEffect.prototype &&
    CSS.supports("clip-path", 'path(evenodd, "M0 0 H1 V1 Z")');
  root.classList.toggle("fade-mode", !canReveal && !reduceMotion.matches);
  if (canReveal) void revealMode(mode, event.currentTarget);
  else renderMode(mode);
}

for (const event of ["pagehide", "resize", "scroll"]) {
  window.addEventListener(event, finishReveal, {passive: true});
}
reduceMotion.addEventListener("change", event => {
  if (event.matches) finishReveal();
});
document.addEventListener("click", event => {
  if (reveal && !event.target.closest(".mode-switch")) finishReveal();
}, true);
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
  if (event.key === preferenceKey || event.key === null) {
    finishReveal();
    renderMode(storedMode());
  }
});
