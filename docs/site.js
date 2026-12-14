"use strict";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

const cover = document.querySelector(".hero-art");
if (cover) {
  const imprint = cover.querySelector(".stone img");
  const lock = cover.querySelector(".frost-lock");
  let opening = null;

  function resetCover() {
    opening = null;
    cover.classList.remove("opening-demo");
  }

  // Ссылки остаются обычными для новой вкладки и при отключённой анимации.
  document.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!link.hasAttribute("data-open-demo")) {
      resetCover();
      return;
    }
    if (opening) {
      event.preventDefault();
      return;
    }
    if (reduced.matches || !imprint?.naturalWidth || !lock?.getAnimations) return;
    const box = cover.getBoundingClientRect();
    if (box.top >= innerHeight || box.bottom <= 0) return;

    cover.classList.add("opening-demo");
    // Загрузка начинается, когда исчезает замок. Отпечаток ещё проявляется.
    const press = lock.getAnimations().find(animation => animation.animationName === "press-lock");
    if (!press) return resetCover();
    event.preventDefault();
    opening = press;
    // При смене настройки движения во время нажатия сразу завершаем переход.
    const enter = () => {
      if (opening === press) window.location.assign(link.href);
    };
    press.finished.then(enter, enter);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && opening) resetCover();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) resetCover();
  });

  const sampleRows = Array.from(document.querySelectorAll(".vault-sample li"));
  const nativeScroll = CSS.supports("animation-timeline: view()") && CSS.supports("animation-range: exit 0% exit 75%");
  let frame = 0;
  const clamp = value => Math.max(0, Math.min(1, value));

  function paintScroll() {
    frame = 0;
    const bounds = cover.getBoundingClientRect();
    const listTop = sampleRows[0]?.getBoundingClientRect().top;
    const startTop = Math.min(bounds.top + window.scrollY, window.innerHeight * .74);
    const progress = clamp((startTop - bounds.top) / Math.max(1, startTop + bounds.height * .32));
    const shift = (42 * progress - 21).toFixed(2) + "%";
    if (cover.style.getPropertyValue("--light-shift") !== shift) cover.style.setProperty("--light-shift", shift);
    sampleRows.forEach((row, i) => {
      // Stagger the rows evenly even when the interactive first row wraps.
      const reveal = clamp((.90 - listTop / window.innerHeight - i * .075) / .22);
      const value = reveal.toFixed(3);
      if (row.style.getPropertyValue("--row-reveal") !== value) row.style.setProperty("--row-reveal", value);
    });
  }

  function schedulePaint() {
    if (!frame) frame = requestAnimationFrame(paintScroll);
  }

  function syncMotion() {
    if (reduced.matches) {
      window.removeEventListener("scroll", schedulePaint);
      window.removeEventListener("resize", schedulePaint);
      window.removeEventListener("pageshow", schedulePaint);
      cancelAnimationFrame(frame);
      frame = 0;
      return;
    }
    window.addEventListener("scroll", schedulePaint, {passive: true});
    window.addEventListener("resize", schedulePaint);
    window.addEventListener("pageshow", schedulePaint);
    schedulePaint();
  }

  if (!nativeScroll) {
    reduced.addEventListener("change", syncMotion);
    syncMotion();
  }
}

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      target.classList.toggle("arrive", isIntersecting && !reduced.matches);
      if (isIntersecting) observer.unobserve(target);
    }
  }, {threshold: .12});
  document.querySelectorAll(".enter").forEach(node => observer.observe(node));
}
document.querySelectorAll(".detail-toggle").forEach(button => {
  button.addEventListener("click", () => {
    const open = button.getAttribute("aria-expanded") !== "true";
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    button.setAttribute("aria-expanded", String(open));
    panel.inert = !open;
    panel.classList.toggle("open", open);
  });
});
const form = document.querySelector(".contact-form");
if (form) {
  let attempt;
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("button");
    if (button.disabled) return;
    const status = form.querySelector(".form-status");
    const email = form.elements.email.value.trim();
    const message = form.elements.message.value.trim();
    if (message.length < 5) { status.textContent = "Добавьте хотя бы пять символов в текст обращения."; form.elements.message.focus(); return; }
    if (!attempt || attempt.email !== email || attempt.message !== message) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      attempt = {email, message, id:Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("")};
    }
    button.disabled = true;
    status.textContent = "Отправляем заявку…";
    try {
      const response = await fetch(form.action,{method:"POST", headers:{"Content-Type":"application/json"},body:JSON.stringify(attempt),signal:AbortSignal.timeout(15000)});
      const result = await response.json();
      if (!response.ok || result.saved !== true) throw Error("not saved");
      status.textContent = "Заявка получена. Адрес для ответа — " + email + ".";
      form.reset();
      attempt = null;
    } catch { status.textContent = "Не удалось подтвердить отправку. Текст сохранён в форме. Попробуйте ещё раз."; }
    finally { button.disabled = false; }
  });
}
