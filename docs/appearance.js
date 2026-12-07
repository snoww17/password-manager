"use strict";
const palettes = [
  {id:"coal", name:"Матовый уголь", colors:["#151515","#262626","#A9A9A6","#E1E0DC"], light:["#F1F0ED","#E5E4E0","#595954","#232321"]},
  {id:"ink", name:"Чернильный синий", colors:["#141B25","#202B39","#A4B2C5","#E4E6E9"], light:["#EEF1F4","#E0E6EB","#4C6074","#1D2936"]},
  {id:"graphite", name:"Тёплый графит", colors:["#252322","#35312F","#B1A69D","#E7E1DC"], light:["#F2EFEC","#E8E2DD","#68584E","#2C2622"]},
  {id:"slate", name:"Серый сланец", colors:["#282E35","#39434D","#A6B4BF","#E5E9EC"], light:["#EFF2F2","#E2E7E8","#4D6067","#263033"]},
  {id:"midnight", name:"Полуночный индиго", colors:["#191B2A","#292D42","#A5A9C3","#E4E3ED"], light:["#F0EFF4","#E3E2EA","#575A72","#262737"]}
];
const preferenceKey = "snoww.project-presentation.v1";
function storedPreferences() {
  try { return JSON.parse(localStorage.getItem(preferenceKey)) || {}; } catch { return {}; }
}
function readAppearance(saved) {
  const hasMode = saved.mode === "light" || saved.mode === "dark";
  return {
    theme: (hasMode && palettes.find(p => p.id === saved.theme)) || palettes[0],
    mode: hasMode ? saved.mode : "dark"
  };
}
function paintAppearance(theme, mode) {
  const root = document.documentElement;
  const colors = mode === "light" ? theme.light : theme.colors;
  root.dataset.theme = theme.id;
  root.dataset.mode = mode;
  ["--base","--panel","--accent","--paper"].forEach((key,i) => root.style.setProperty(key,colors[i]));
  document.querySelector('meta[name="theme-color"]').content = colors[0];
}
const appearance = readAppearance(storedPreferences());
function renderAppearance() {
  const {theme,mode} = appearance;
  paintAppearance(theme,mode);
  const button = document.querySelector(".mode-switch");
  if (button) {
    button.setAttribute("aria-checked", String(mode === "light"));
    button.title = mode === "light" ? "Включить тёмную тему" : "Включить светлую тему";
  }
  window.dispatchEvent(new Event("snowward-appearance"));
}
function setAppearance(theme, mode) {
  Object.assign(appearance, {theme,mode});
  try { localStorage.setItem(preferenceKey, JSON.stringify({theme:theme.id,mode})); } catch {}
  renderAppearance();
}
renderAppearance();
document.addEventListener("DOMContentLoaded", () => {
  renderAppearance();
  document.querySelector(".mode-switch")?.addEventListener("click", () => {
    setAppearance(appearance.theme, appearance.mode === "light" ? "dark" : "light");
  });
});
function syncAppearance() {
  const saved = storedPreferences();
  if (Object.keys(saved).length) Object.assign(appearance,readAppearance(saved));
  renderAppearance();
}
window.addEventListener("pageshow", syncAppearance);
window.addEventListener("storage", event => { if (event.key === preferenceKey) syncAppearance(); });
