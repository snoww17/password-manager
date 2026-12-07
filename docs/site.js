"use strict";
const designPage = !!document.querySelector("#palettes");
function renderPalette() {
  const {theme, mode} = appearance;
  const colors = mode === "light" ? theme.light : theme.colors;
  document.getElementById("applied").textContent = theme.name + " · " + colors.join(" / ");
  document.querySelectorAll(".palette").forEach((label,i) => {
    const palette = palettes[i];
    const shades = mode === "light" ? palette.light : palette.colors;
    label.querySelector("input").checked = palette.id === theme.id;
    label.querySelectorAll(".swatches i").forEach((swatch,j) => swatch.style.backgroundColor = shades[j]);
    label.querySelector("em").textContent = shades[0];
  });
}
function makePaletteChoices(container) {
  for (const item of palettes) {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    const content = document.createElement("span");
    label.className = "palette";
    radio.type = "radio";
    radio.className = "choice-input";
    radio.name = "theme";
    radio.value = item.id;
    radio.checked = item === appearance.theme;
    radio.addEventListener("change", () => { if (radio.checked) { setAppearance(item, appearance.mode); } });
    content.className = "palette-inner";
    const strip = document.createElement("span");
    strip.className = "swatches";
    strip.setAttribute("aria-hidden", "true");
    for (const color of item.colors) {
      const chip = document.createElement("i");
      chip.style.backgroundColor = color;
      strip.append(chip);
    }
    const code = document.createElement("em");
    code.textContent = item.colors[0];
    content.append(strip, item.name, code);
    label.append(radio,content);
    container.append(label);
  }
}
if (designPage) {
  makePaletteChoices(document.getElementById("palettes"));
  renderPalette();
  window.addEventListener("snowward-appearance", renderPalette);
  document.querySelector('nav a[href="design.html"]').setAttribute("aria-current","page");
}
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
if ("IntersectionObserver" in window) {
  function observeEntrance(className, root = null) {
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        target.classList.toggle("arrive", isIntersecting && !reduced.matches);
        if (isIntersecting && !root) observer.unobserve(target);
      }
    }, {root, threshold: .12});
    document.querySelectorAll(className).forEach(node => observer.observe(node));
  }
  observeEntrance(".enter");
  if (designPage) observeEntrance(".mini-row",document.querySelector(".mini-scroll"));
}
document.querySelectorAll(".detail-toggle").forEach(button => {
  button.addEventListener("click", () => {
    const open = button.getAttribute("aria-expanded") !== "true";
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    button.setAttribute("aria-expanded", String(open));
    panel.inert = !open;
    panel.classList.toggle("open", open);
    if (panel.id === "mini-info") document.getElementById("fold-status").textContent = open ? "Карточка раскрыта" : "Карточка свёрнута";
  });
});
document.addEventListener("click", event => {
  const button = event.target.closest(".press");
  if (!button || reduced.matches) return;
  button.classList.remove("pulse");
  void button.offsetWidth;
  button.classList.add("pulse");
});
if (designPage) {
  const list = document.querySelector(".mini-scroll");
  let replay;
  document.getElementById("scroll-play").addEventListener("click", () => {
    clearTimeout(replay);
    list.scrollTo({top:0, behavior:"instant"});
    replay = setTimeout(() => list.scrollTo({top:list.scrollHeight, behavior:reduced.matches ? "instant" : "smooth"}), reduced.matches ? 0 : 350);
  });
  let count = 0;
  document.getElementById("press-test").addEventListener("click", () => {
    count++;
    document.getElementById("press-status").textContent = "Нажатий зарегистрировано · " + count;
  });
}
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
