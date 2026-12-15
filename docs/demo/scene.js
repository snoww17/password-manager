"use strict";

(() => {
  const root = document.documentElement;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const key = "snowward.snow";
  const snow = document.querySelector(".snow");
  const button = document.querySelector(".snow-switch");
  const emblem = document.querySelector(".emblem");
  if (!snow || !emblem) return;
  const login = !!document.querySelector("#auth");

  const aurora = document.querySelector(".aurora");
  const auroraButton = document.querySelector(".aurora-switch");
  if (aurora && auroraButton) {
    const preference = "snowward.aurora";
    const parallax = matchMedia("(hover: hover) and (pointer: fine)");
    let enabled = true;
    let frame = 0, x = 0, y = 0;
    function move(event) {
      if (event.pointerType !== "mouse") return;
      x = (event.clientX / innerWidth - .5) * Math.min(32, innerWidth * .017);
      y = (event.clientY / innerHeight - .5) * Math.min(22, innerHeight * .024);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        aurora.style.translate = `${x}px ${y}px`;
        frame = 0;
      });
    }
    function center() {
      cancelAnimationFrame(frame);
      frame = 0;
      aurora.style.removeProperty("translate");
    }
    function syncAurora() {
      const active = enabled && document.body.hasAttribute("data-unlocked") && !document.hidden && !motion.matches;
      auroraButton.setAttribute("aria-checked", String(enabled));
      auroraButton.title = enabled ? "Выключить северное сияние" : "Включить северное сияние";
      aurora.classList.toggle("enabled", enabled);
      aurora.classList.toggle("running", active);
      if (active && parallax.matches) {
        document.addEventListener("pointermove", move, {passive: true});
      } else {
        document.removeEventListener("pointermove", move);
        center();
      }
    }
    function restoreAurora() {
      try { enabled = localStorage.getItem(preference) !== "off"; } catch {}
      syncAurora();
    }
    auroraButton.addEventListener("click", () => {
      enabled = !enabled;
      try { localStorage.setItem(preference, enabled ? "on" : "off"); } catch {}
      syncAurora();
    });
    document.documentElement.addEventListener("pointerleave", center);
    window.addEventListener("blur", center);
    window.addEventListener("pageshow", restoreAurora);
    window.addEventListener("storage", event => { if (!event.key || event.key === preference) restoreAurora(); });
    document.addEventListener("visibilitychange", syncAurora);
    document.addEventListener("snowward:screen", syncAurora);
    parallax.addEventListener("change", syncAurora);
    motion.addEventListener("change", syncAurora);
    restoreAurora();
  }

  // Six branches around a hollow hexagon. The same cut is used on the button and the lock.
  const crystal = Array.from({length: 6}, (_, i) =>
    `<path transform="rotate(${i*60})" d="M0 -4V-17 M-4 -14L0 -10L4 -14 M0 -4L3.464 -2"/>`).join("");
  for (const mark of document.querySelectorAll(".flake")) {
    mark.innerHTML = `<g stroke-width="2.6" transform="translate(12 12) scale(.6)">${crystal}</g>`;
  }
  emblem.innerHTML = `<svg aria-hidden="true" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="steel" x2="1" y2=".3">
        <stop stop-color="#6b8193"/><stop offset=".13" stop-color="#f8fdff"/>
        <stop offset=".35" stop-color="#c5d6e5"/><stop offset=".6" stop-color="#6e869e"/>
        <stop offset=".84" stop-color="#dfeefc"/><stop offset="1" stop-color="#6e8498"/>
      </linearGradient>
      <linearGradient id="face" x1=".15" y1="0" x2=".8" y2="1">
        <stop stop-color="#f8fcff"/><stop offset=".4" stop-color="#ccdce8"/>
        <stop offset=".76" stop-color="#93acc2"/><stop offset="1" stop-color="#d7e5ef"/>
      </linearGradient>
    </defs>
    <g class="shackle" fill="none" stroke-linecap="round">
      <path d="M33 59V39a27 27 0 0 1 54 0v12" stroke="var(--edge)" stroke-width="13"/>
      <path d="M33 59V39a27 27 0 0 1 54 0v12" stroke="url(#steel)" stroke-width="11"/>
      <path d="M29 51V39a31 31 0 0 1 57 -17" stroke="white" opacity=".8" stroke-width="1.4"/>
    </g>
    <path d="M29 49H91L103 61V99L91 111H29L17 99V61Z" fill="url(#steel)" stroke="var(--edge)"/>
    <path d="M29 44H91L103 56V95L91 107H29L17 95V56Z" fill="url(#face)" stroke="var(--rim)"/>
    <path d="M29 44L33 49H87L91 44M17 56L23 59V92L17 95" fill="#ffffff85"/>
    <path d="M103 56L97 59V92L103 95M29 107L33 102H87L91 107" fill="#39556c52"/>
    <path d="M17 57L29 44H91L103 56" fill="none" stroke="var(--glint)" stroke-width="1.3"/>
    <path d="M23 60L34 49H88L97 59V92L87 102H33L23 92Z" stroke="#f8fcff88" fill="none"/>
    <g class="crystal" stroke="#162b40" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.65" fill="none">
      <g transform="translate(60 75) scale(1.25)">${crystal}</g>
    </g>
  </svg>`;

  let enabled = true;
  let visible = false;
  const economy = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 2 ||
    navigator.connection?.saveData;

  // Keep the existing particles on resize. Only their travel distance changes.
  function sizeSnow() {
    const width = snow.clientWidth, height = snow.clientHeight;
    if (!width || !height) return;
    snow.style.setProperty("--height", `${height + 10}px`);
    const total = width < 600 ? 18 : width < 1000 ? 32 : 54;
    const count = Math.round(total * (login ? .52 : 1) * (economy ? .65 : 1));
    const gap = Math.min(width * .32, login ? 230 : 340);
    while (snow.childElementCount > count) snow.lastElementChild.remove();
    for (let i = snow.childElementCount; i < count; i++) {
      const flake = document.createElement("i");
      const depth = (i % 3 + Math.random()) / 3;
      const duration = height / (10 + depth * 24);
      const drift = Math.min(width * .2, duration * 4);
      const x = Math.random() * (width + drift) - drift;
      const side = Math.abs(x + drift / 2 - width / 2);
      flake.style.left = `${x / width * 100}%`;
      flake.style.setProperty("--duration", `${duration}s`);
      flake.style.setProperty("--offset", `${-Math.random() * duration}s`);
      flake.style.setProperty("--drift", `${drift}px`);
      flake.style.setProperty("--size", .31 + depth * .68);
      flake.style.setProperty("--alpha", .2 + depth * .52);
      flake.style.setProperty("--quiet", Math.max(.07, Math.min(1, (side - gap) / 70)));
      snow.append(flake);
    }
  }

  function sync() {
    const on = enabled && !motion.matches;
    button.setAttribute("aria-checked", String(on));
    button.disabled = motion.matches;
    button.title = motion.matches ? "Анимации отключены в системе" : on ? "Выключить снег" : "Включить снег";
    const active = on && visible && !document.hidden && !document.body.hasAttribute("data-unlocked");
    snow.hidden = !on;
    snow.classList.toggle("running", active);
    if (active) sizeSnow();
  }

  function restore() {
    try { enabled = localStorage.getItem(key) !== "off"; } catch {}
    sync();
  }
  button.addEventListener("click", () => {
    enabled = !enabled;
    try { localStorage.setItem(key, enabled ? "on" : "off"); } catch {}
    sync();
  });
  const scene = snow.parentElement;
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(scene);
  new ResizeObserver(sync).observe(scene);
  document.addEventListener("visibilitychange", sync);
  document.addEventListener("snowward:screen", sync);
  motion.addEventListener("change", sync);
  window.addEventListener("pagehide", () => snow.classList.remove("running"));
  window.addEventListener("pageshow", restore);
  window.addEventListener("storage", event => { if (!event.key || event.key === key) restore(); });
  restore();

  // Carry only the visible lock pose, including a hover still in progress.
  const pathKey = "snowward.crossing";
  const mark = emblem.querySelector(".crystal");
  const shackle = emblem.querySelector(".shackle");
  function angleOf(node) {
    const {a, b} = new DOMMatrixReadOnly(getComputedStyle(node).transform);
    return Math.atan2(b, a) * 180 / Math.PI;
  }
  function saveOrigin() {
    if (motion.matches || document.body.hasAttribute("data-unlocked") ||
        document.querySelector('#auth-password[type="text"]')) return;
    const rect = emblem.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= innerHeight) return;
    const origin = {login, time: Date.now(), x: rect.left, y: rect.top, size: rect.width,
      angle: angleOf(mark), shackle: getComputedStyle(shackle).transform};
    try { sessionStorage.setItem(pathKey, JSON.stringify(origin)); } catch {}
  }
  let navigating = false;
  document.addEventListener("click", event => {
    const link = event.target.closest("[data-open-demo], [data-enter], #site-home, #home");
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey || document.body.hasAttribute("data-unlocked")) return;
    if (navigating) { event.preventDefault(); return; }
    navigating = true;
    saveOrigin();
    link.classList.add("pressed");
    // A cancelled navigation must leave the links usable.
    setTimeout(() => { navigating = false; link.classList.remove("pressed"); }, 1000);
  });
  window.addEventListener("pagehide", saveOrigin);

  function arrive(native) {
    navigating = false;
    document.querySelector(".pressed")?.classList.remove("pressed");
    let origin;
    try {
      origin = JSON.parse(sessionStorage.getItem(pathKey));
      sessionStorage.removeItem(pathKey);
    } catch {}
    if (!origin || origin.login === login || Date.now() - origin.time > 5000 ||
        motion.matches || document.body.hasAttribute("data-unlocked")) {
      native?.skipTransition();
      return;
    }
    const target = emblem.getBoundingClientRect();
    if (!target.width || target.bottom < 0 || !emblem.animate) return;
    const style = getComputedStyle(root);
    const easing = style.getPropertyValue("--lock-ease").trim();
    const duration = parseFloat(style.getPropertyValue("--lock-time"));
    if (!native) {
      const dx = origin.x - target.left + (origin.size - target.width) / 2;
      const dy = origin.y - target.top + (origin.size - target.height) / 2;
      emblem.animate([
        {transform: `translate(${dx}px,${dy}px) scale(${origin.size / target.width})`},
        {transform: "none"}
      ], {duration, easing});
    }
    shackle.animate([{transform: origin.shackle, offset: 0}],
      {duration: 440, delay: 70, easing, fill: "backwards"});
    // Six identical arms let us finish the turn at the resting angle.
    const from = (origin.angle || 0) + (login ? -60 : 60);
    mark.animate([{transform: `rotate(${from}deg)`}, {transform: "rotate(0deg)"}], {duration, easing});
    if (enabled && login && !economy) {
      for (let i = 0; i < 10; i++) {
        const part = document.createElement("i");
        part.className = "shard";
        emblem.append(part);
        const angle = Math.PI * i / 5;
        const r = 62 + i % 3 * 9;
        const burst = part.animate([
          {opacity: 0, transform: "none"},
          {opacity: .86, offset: .18},
          {opacity: 0, transform: `translate(${Math.cos(angle)*r}px,${Math.sin(angle)*r}px) scale(.3) rotate(90deg)`}
        ], {duration: 480, easing: "ease-out", delay: 140, fill: "both"});
        burst.finished.then(() => part.remove(), () => part.remove());
      }
    }
    const parts = login ? [".plate", ".auth-heading", ".identity", ".passphrase", ".submit-area", ".auth-footer"]
      : ["#hero-name", ".intro", ".actions", ".discover"];
    parts.forEach((selector, i) => {
      const node = document.querySelector(selector);
      const entry = node.animate([{opacity: 0, transform: "translateY(13px)"}, {opacity: 1, transform: "none"}],
        {duration: 395, delay: 185 + 52 * i, easing: style.getPropertyValue("--ease"), fill: "backwards"});
      const showImmediately = () => entry.finish();
      node.addEventListener("focusin", showImmediately, {once: true});
      const cleanup = () => node.removeEventListener("focusin", showImmediately);
      entry.finished.then(cleanup, cleanup);
    });
  }
  // pagereveal precedes the first paint. pageshow covers older engines and bfcache.
  if ("onpagereveal" in window) {
    window.addEventListener("pagereveal", event => arrive(event.viewTransition));
  } else {
    window.addEventListener("pageshow", () => arrive());
  }
})();
