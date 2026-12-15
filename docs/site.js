"use strict";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

const menu = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#navigation");
function setMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  navigation.classList.toggle("expanded", open);
}
menu.addEventListener("click", () => setMenu(!navigation.classList.contains("expanded")));
document.addEventListener("click", event => {
  if (!menu.contains(event.target)) setMenu(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && navigation.classList.contains("expanded")) {
    setMenu(false);
    menu.focus();
  }
});
document.addEventListener("focusin", event => {
  if (!menu.contains(event.target) && !navigation.contains(event.target)) setMenu(false);
});

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      target.classList.toggle("arrive", isIntersecting && !reduced.matches);
      if (isIntersecting) observer.unobserve(target);
    }
  }, {threshold: .12});
  document.querySelectorAll(".enter, .vault-sample li").forEach(node => observer.observe(node));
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
