import { demoMode } from './config.js?v=6750e46d';
import { createSearch } from './entry-search.js';
import { autoAnimate } from './auto-animate.js';
import {
  createElement, Search, Eye, EyeOff, Copy, Pencil, Trash2, Plus, ShieldCheck,
  Dices, Save, ChevronRight, CircleHelp,
} from './lucide.js';
import { scoreEntries, prepareEstimator, stopEstimator } from './strength.js?v=dae62013';
import { avatarChanges, avatarIcon, clearAvatarPicker, clearAvatars, openAvatarPicker, showAvatar } from './avatars.js';

const $ = (id) => document.getElementById(id);
function icon(shape) {
  return createElement(shape, { class: 'action-icon', 'aria-hidden': 'true', 'stroke-width': 1.75 });
}

for (const [id, shape] of Object.entries({
  'start-tour': CircleHelp, 'security-tour': CircleHelp, 'security-open': ShieldCheck,
  'new-entry': Plus, 'show-password': Eye, 'copy-password': Copy, 'edit-entry': Pencil,
  'delete-entry': Trash2, generate: Dices, save: Save,
})) $(id).prepend(icon(shape));
$('search').before(icon(Search));

function masterVisible(visible) {
  const button = $('auth-eye');
  $('auth-password').type = visible ? 'text' : 'password';
  button.replaceChildren(icon(visible ? EyeOff : Eye));
  button.setAttribute('aria-pressed', String(visible));
  button.title = visible ? 'Скрыть мастер-пароль' : 'Показать мастер-пароль';
  button.setAttribute('aria-label', button.title);
}
$('auth-eye').addEventListener('click', () => masterVisible($('auth-password').type === 'password'));

const screens = ['auth', 'vault', 'detail', 'editor', 'security'];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let listMotion;
let tour;
const state = {
  token: null,
  screen: 'auth',
  navigation: 0,
  search: null,
  entry: null,
  editing: null,
  fixing: false,
  register: false,
  listRequest: 0,
};
let passwordTimer;
let confirmation;
let strengthTimer;
let strengthRequest = 0;
const strengthLabels = ['Очень слабый', 'Слабый', 'Недостаточно надёжный', 'Надёжный', 'Очень надёжный'];
const demoApi = demoMode ? (await import('./demo.js?v=4ad231fa')).demoApi : null;
$('security-open').hidden = !demoMode;

class ApiError extends Error {
  constructor(status, detail) {
    super(`HTTP ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

async function api(path, { method = 'GET', body, authenticated = true, binary = false } = {}) {
  const token = authenticated ? state.token : null;
  try {
    if (demoApi) return await demoApi(path, method, body, token);
    return await fetchApi(path, method, body, token, binary);
  } catch (error) {
    if (error.status === 401 && token && state.token === token) {
      resetSession('Сессия завершилась. Войдите снова.');
    }
    throw error;
  }
}

async function fetchApi(path, method, body, token, binary) {
  const headers = { Accept: binary ? 'image/webp' : 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(new URL(path.slice(1), document.baseURI), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error('Не удалось связаться с сервером. Проверьте подключение и повторите попытку.');
  }

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ApiError(response.status, error?.detail);
  }
  if (response.status === 204) return;
  return binary ? response.blob() : response.json();
}

function describeError(error) {
  switch (error.status) {
    case 401: return 'Проверьте имя пользователя и мастер-пароль.';
    case 403: return 'Неверный мастер-пароль.';
    case 404: return 'Запись не найдена. Вернитесь к списку.';
    case 409: return 'Не удалось выполнить действие из-за конфликта данных.';
    case 413: return typeof error.detail === 'string' ? error.detail : 'Файл превышает допустимый размер.';
    case 422: return typeof error.detail === 'string' ? error.detail : 'Проверьте введённые данные.';
    default:
      return error.status
        ? 'Сервер не смог выполнить запрос. Повторите попытку.'
        : 'Не удалось выполнить запрос. Проверьте подключение и повторите попытку.';
  }
}

function message(id, value = '', type = 'success') {
  const element = $(id);
  element.textContent = value;
  element.dataset.type = type;
  element.hidden = value === '';
}

function show(screen) {
  tour?.close();
  stopListMotion();
  clearAvatars();
  $('detail-avatar').replaceChildren();
  if (state.screen === 'detail') {
    hidePassword();
    cancelConfirmation();
  }
  if (state.screen === 'editor' && screen !== 'editor') {
    clearTimeout(strengthTimer);
    strengthRequest++;
    $('entry-form').reset();
    setPasswordVisible(false);
    clearAvatarPicker();
  }
  const previous = state.screen;
  state.screen = screen;
  state.navigation += 1;
  for (const id of screens) $(id).hidden = id !== screen;
  document.dispatchEvent(new Event('snowward:screen'));
  if (!reducedMotion.matches && previous !== screen && Element.prototype.animate) {
    $(screen).animate([{opacity: 0, transform: 'translateY(12px)'}, {opacity: 1, transform: 'none'}],
      {duration: 360, easing: 'cubic-bezier(.22,1,.36,1)'});
  }
  $(`${screen}-title`).focus({ preventScroll: true });
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  return state.navigation;
}

function resetSession(info = '') {
  stopEstimator();
  state.token = null;
  delete document.body.dataset.unlocked;
  state.search = null;
  state.entry = null;
  state.editing = null;
  state.fixing = false;
  $('weak-list').replaceChildren();
  $('reused-list').replaceChildren();
  $('security-results').hidden = true;
  state.listRequest += 1;
  $('account').hidden = true;
  $('username').textContent = '';
  $('search').value = '';
  $('entries').replaceChildren();
  $('detail-content').hidden = true;
  $('detail-service').textContent = '';
  $('detail-login').textContent = '';
  $('auth-form').reset();
  if ($('delete-dialog').open) $('delete-dialog').close('cancel');
  setAuthMode(false);
  show('auth');
  message('global-message', info);
}

function setAuthMode(register) {
  masterVisible(false);
  state.register = register;
  $('auth-title').textContent = register ? 'Создание аккаунта' : 'Вход в хранилище';
  $('auth-description').textContent = register
    ? 'Придумайте имя пользователя и мастер-пароль.'
    : 'Введите имя пользователя и мастер-пароль.';
  $('auth-submit').textContent = register ? 'Создать аккаунт' : 'Войти';
  $('auth-toggle').textContent = register ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт';
  $('auth-password').autocomplete = register ? 'new-password' : 'current-password';
  $('auth-password').value = '';
  $('user-hint').hidden = !register;
  $('auth-hint').hidden = !register;
  message('auth-message');
  if (demoMode) fillDemo();
}

async function whileBusy(buttons, task) {
  for (const id of buttons) $(id).disabled = true;
  try {
    await task();
  } finally {
    for (const id of buttons) $(id).disabled = false;
  }
}

async function openVault(username, token) {
  state.token = token;
  document.body.dataset.unlocked = '';
  $('auth-form').reset();
  masterVisible(false);
  message('auth-message');
  message('global-message');
  $('username').textContent = username;
  $('account').hidden = false;
  await openList();
  if (demoMode && state.token === token) prepareEstimator();
}

async function openList(notice = '', removedId = null) {
  state.entry = null;
  show('vault');
  await loadEntries(notice, removedId);
}

function stopListMotion() {
  listMotion?.destroy();
  listMotion = null;
  for (const row of $('entries').querySelectorAll('li[inert]')) row.remove();
}

function startListMotion() {
  if (!reducedMotion.matches && Element.prototype.animate) {
    listMotion = autoAnimate($('entries'), { duration: 190, easing: 'ease-out' });
  }
}

reducedMotion.addEventListener('change', () => {
  stopListMotion();
  if (state.screen === 'vault' && state.search) startListMotion();
});

function entryButton(entry, position, active) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'entry-button';
  button.dataset.entryId = entry.id;

  const icon = avatarIcon(entry.service, position % 4);
  void showAvatar(api, entry, icon, () => active() && item.isConnected && !item.inert);

  const info = document.createElement('span');
  info.className = 'entry-info';
  const name = document.createElement('span');
  name.className = 'entry-name';
  name.textContent = entry.service;
  const login = document.createElement('span');
  login.className = 'entry-login';
  login.textContent = entry.login;
  info.append(name, login);

  const arrow = createElement(ChevronRight, { class: 'entry-arrow', 'aria-hidden': 'true' });
  button.append(icon, info, arrow);
  item.append(button);
  return item;
}

function renderEntries() {
  const query = $('search').value.trim();
  const entries = state.search?.(query) ?? [];
  const { listRequest, navigation } = state;
  const active = () => listRequest === state.listRequest && navigation === state.navigation;
  const list = $('entries');
  // AutoAnimate temporarily puts outgoing rows back into the list. Only
  // reconcile live buttons, preserving their identity when their order changes.
  const rows = new Map(Array.from(list.querySelectorAll('li:not([inert])'), row =>
    [row.firstElementChild.dataset.entryId, row]));
  const ordered = entries.map((entry, index) => {
    const key = String(entry.id);
    const row = rows.get(key) ?? entryButton(entry, index, active);
    rows.delete(key);
    return row;
  });
  for (const row of rows.values()) {
    row.inert = true;
    row.remove();
  }
  let cursor = list.firstElementChild;
  for (const row of ordered) {
    while (cursor?.inert) cursor = cursor.nextElementSibling;
    if (row === cursor) cursor = cursor.nextElementSibling;
    else list.insertBefore(row, cursor);
  }
  $('count').textContent = state.search ? `${query ? 'Найдено' : 'Записей'}: ${entries.length}` : '';
  $('empty').hidden = !state.search || entries.length > 0;
  $('empty').textContent = query ? 'По вашему запросу ничего не найдено.' : 'Записей пока нет. Добавьте первую.';
}

async function loadEntries(notice = '', removedId = null) {
  const request = ++state.listRequest;
  const navigation = state.navigation;
  stopListMotion();
  const list = $('entries');
  const removed = removedId && Array.from(list.children).find(row =>
    row.firstElementChild.dataset.entryId === String(removedId));
  const position = removed && Array.from(list.children).indexOf(removed);
  state.search = null;
  list.replaceChildren();
  renderEntries();
  $('retry').hidden = true;
  $('entries').setAttribute('aria-busy', 'true');
  message('list-message', 'Загружаем записи…', 'loading');
  try {
    const entries = await api('/entries');
    if (request !== state.listRequest || navigation !== state.navigation) return;
    state.search = createSearch(entries);
    renderEntries();
    message('list-message', notice);
    // Deletion is confirmed on a different screen. Restore the departing
    // row for one paint so its neighbours can visibly close the gap.
    if (removed && !reducedMotion.matches) {
      removed.inert = true;
      list.insertBefore(removed, list.children[position] ?? null);
      requestAnimationFrame(() => requestAnimationFrame(() => removed.remove()));
    }
    startListMotion();
  } catch (error) {
    if (request !== state.listRequest || navigation !== state.navigation) return;
    message('list-message', describeError(error), 'error');
    $('retry').hidden = false;
  } finally {
    if (request === state.listRequest) $('entries').setAttribute('aria-busy', 'false');
  }
}

async function openDetail(id, notice = '') {
  $('detail-title').textContent = 'Запись';
  $('detail-content').hidden = true;
  const navigation = show('detail');
  state.entry = null;
  message('detail-message', 'Загружаем запись…', 'loading');
  try {
    const entry = await api(`/entries/${id}`);
    if (navigation !== state.navigation) return;
    state.entry = entry;
    $('detail-title').textContent = entry.service;
    $('detail-service').textContent = entry.service;
    $('detail-login').textContent = entry.login;
    $('detail-content').hidden = false;
    message('detail-message', notice);
    const icon = avatarIcon(entry.service);
    $('detail-avatar').replaceChildren(icon);
    void showAvatar(api, entry, icon, () => navigation === state.navigation);
  } catch (error) {
    if (navigation === state.navigation) message('detail-message', describeError(error), 'error');
  }
}

function setPasswordVisible(visible) {
  $('entry-password').type = visible ? 'text' : 'password';
  $('show-input').setAttribute('aria-pressed', String(visible));
  $('show-input').replaceChildren(icon(visible ? EyeOff : Eye), visible ? 'Скрыть' : 'Показать');
}

function renderIssues(group, ids, entries) {
  const rows = ids.map((id) => {
    const entry = entries.get(id);
    const row = document.createElement('li');
    const info = document.createElement('div');
    const service = document.createElement('strong');
    service.textContent = entry.service;
    const login = document.createElement('span');
    login.textContent = entry.login;
    info.append(service, login);
    const fix = document.createElement('button');
    fix.type = 'button';
    fix.className = 'button button-outline';
    fix.append(icon(Pencil), 'Исправить');
    fix.setAttribute('aria-label', 'Исправить пароль: ' + entry.service + ', ' + entry.login);
    fix.addEventListener('click', () => openEditor(entry, true));
    row.append(info, fix);
    return row;
  });
  $(group + '-list').replaceChildren(...rows);
  $(group + '-count').textContent = String(rows.length);
  $(group + '-empty').hidden = rows.length > 0;
}

async function openSecurity(notice = '') {
  const navigation = show('security');
  $('security-tour').hidden = true;
  $('security-results').hidden = true;
  $('security-retry').hidden = true;
  message('security-message', 'Проверяем записи…', 'loading');
  try {
    const [report, records] = await Promise.all([api('/security'), api('/entries')]);
    if (navigation !== state.navigation) return;
    const entries = new Map(records.map((entry) => [entry.id, entry]));
    for (const group of ['weak', 'reused']) renderIssues(group, report[group], entries);
    $('security-results').hidden = false;
    $('security-tour').hidden = false;
    message('security-message', notice);
    return report;
  } catch (error) {
    if (navigation !== state.navigation) return;
    $('security-retry').hidden = false;
    message('security-message', describeError(error), 'error');
  }
}

function renderStrength(label, score = null) {
  const track = $('strength-track');
  track.removeAttribute('aria-busy');
  $('strength-label').textContent = label;
  track.setAttribute('aria-valuenow', String(score ?? 0));
  track.setAttribute('aria-valuetext', label);
  Array.from(track.children).forEach((segment, i) => segment.classList.toggle('filled', score !== null && i <= score));
}

function updateStrength() {
  clearTimeout(strengthTimer);
  const request = ++strengthRequest;
  if (!$('entry-password').value) {
    renderStrength(state.editing ? 'Нет нового пароля' : 'Введите пароль');
    return;
  }
  $('strength-label').textContent = 'Оценка…';
  $('strength-track').setAttribute('aria-busy', 'true');
  strengthTimer = setTimeout(async () => {
    const entry = { password: $('entry-password').value, service: $('service').value.trim(), login: $('login').value.trim() };
    try {
      const [score] = await scoreEntries([entry]);
      if (request === strengthRequest) renderStrength(strengthLabels[score], score);
    } catch {
      if (request === strengthRequest) renderStrength('Оценка недоступна');
    }
  }, 180);
}

function openEditor(entry = null, fixing = false) {
  prepareEstimator();
  state.editing = entry;
  state.fixing = fixing;
  $('entry-form').reset();
  $('generator').open = fixing;
  setPasswordVisible(false);
  $('editor-title').textContent = entry ? 'Редактирование записи' : 'Новая запись';
  $('editor-back-label').textContent = fixing ? 'К безопасности' : entry ? 'К записи' : 'К списку';
  $('service').value = entry?.service ?? '';
  $('login').value = entry?.login ?? '';
  $('entry-password').required = !entry;
  $('entry-hint').textContent = entry
    ? 'Оставьте поле пустым, чтобы сохранить текущий пароль.'
    : 'Введите пароль или создайте его при помощи генератора.';
  message('editor-message');
  message('generator-message');
  const navigation = show('editor');
  updateStrength();
  openAvatarPicker(api, entry, () => navigation === state.navigation);
  if (fixing) $('entry-password').focus();
}

function leaveEditor() {
  if (state.fixing) return openSecurity();
  return state.editing ? openDetail(state.editing.id) : openList();
}

$('auth-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if ($('auth-submit').disabled) return;
  const body = Object.fromEntries(new FormData(event.currentTarget));
  const register = state.register;
  const navigation = state.navigation;

  void whileBusy(['auth-submit', 'auth-toggle', 'fill-demo'], async () => {
    message('auth-message');
    $('auth-submit').textContent = register ? 'Создаём аккаунт…' : 'Входим…';
    $('auth-form').setAttribute('aria-busy', 'true');
    try {
      if (register) await api('/auth/register', { method: 'POST', body, authenticated: false });
      const session = await api('/auth/login', { method: 'POST', body, authenticated: false });
      if (navigation === state.navigation) await openVault(body.username.trim().toLowerCase(), session.access_token);
    } catch (error) {
      if (navigation !== state.navigation) return;
      message('auth-message', register && error.status === 409
        ? 'Это имя пользователя уже занято.'
        : describeError(error), 'error');
    } finally {
      $('auth-form').removeAttribute('aria-busy');
      $('auth-submit').textContent = state.register ? 'Создать аккаунт' : 'Войти';
    }
  });
});

$('auth-toggle').addEventListener('click', () => {
  setAuthMode(!state.register);
  if (!reducedMotion.matches) $('auth-form').animate?.([{opacity: .45}, {opacity: 1}], {duration: 240});
  $('auth-user').focus();
});
$('logout').addEventListener('click', () => {
  const logout = api('/auth/logout', { method: 'POST' });
  resetSession();
  void logout.catch(() => {});
});
$('home').addEventListener('click', (event) => {
  if (state.token) {
    event.preventDefault();
    void openList();
  }
});
$('new-entry').addEventListener('click', () => openEditor());
$('security-open').addEventListener('click', () => void openSecurity());
$('security-back').addEventListener('click', () => void openList());
$('security-retry').addEventListener('click', () => void openSecurity());
for (const id of ['service', 'login', 'entry-password']) $(id).addEventListener('input', updateStrength);
$('search').addEventListener('input', renderEntries);
$('retry').addEventListener('click', () => void loadEntries());
document.querySelector('[data-back]').addEventListener('click', () => void openList());
$('entries').addEventListener('click', (event) => {
  const button = event.target.closest('[data-entry-id]');
  if (button) void openDetail(button.dataset.entryId);
});
$('editor-back').addEventListener('click', () => void leaveEditor());
$('cancel').addEventListener('click', () => void leaveEditor());
$('edit-entry').addEventListener('click', () => openEditor(state.entry));
$('show-input').addEventListener('click', () => setPasswordVisible($('entry-password').type === 'password'));

$('generate').addEventListener('click', () => {
  const length = $('length').valueAsNumber;
  const groups = [...document.querySelectorAll('[name="group"]:checked')].map((input) => input.value);
  if (!Number.isInteger(length) || length < 8 || length > 128 || !groups.length) {
    message('generator-message', 'Введите длину от 8 до 128 и выберите хотя бы одну группу символов.', 'error');
    return;
  }
  const navigation = state.navigation;
  void whileBusy(['generate', 'save'], async () => {
    message('generator-message', 'Создаём пароль…', 'loading');
    try {
      const result = await api('/passwords/generate', { method: 'POST', body: { length, groups } });
      if (navigation !== state.navigation) return;
      $('entry-password').value = result.password;
      updateStrength();
      message('generator-message', 'Пароль подставлен в поле формы.');
      if (tour?.pointingAt('generate')) tour.showSave();
    } catch (error) {
      if (navigation === state.navigation) message('generator-message', describeError(error), 'error');
    }
  });
});

$('entry-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = new FormData(event.currentTarget);
  const body = { service: fields.get('service').trim(), login: fields.get('login').trim() };
  const editing = state.editing;
  const guided = tour?.pointingAt('save');
  const password = fields.get('password');
  if (!body.service || !body.login) {
    message('editor-message', 'Заполните название сервиса и логин.', 'error');
    return;
  }
  if (!editing || password) body.password = password;
  const navigation = state.navigation;
  void whileBusy(['save', 'generate'], async () => {
    message('editor-message', 'Сохраняем запись…', 'loading');
    try {
      Object.assign(body, await avatarChanges());
      if (navigation !== state.navigation) return;
      const saved = await api(editing ? `/entries/${editing.id}` : '/entries', {
        method: editing ? 'PUT' : 'POST',
        body,
      });
      if (navigation === state.navigation) {
        if (state.fixing) {
          const report = await openSecurity('Запись сохранена. Проверка обновлена.');
          if (guided && report) tour.showResult(report);
        } else await openDetail(saved.id, editing ? 'Изменения сохранены.' : 'Запись добавлена.');
      }
    } catch (error) {
      if (navigation === state.navigation) message('editor-message', describeError(error), 'error');
    }
  });
});

function hidePassword() {
  clearTimeout(passwordTimer);
  $('password-value').textContent = '';
  $('password-value').hidden = true;
  $('password-mask').hidden = false;
  $('show-password').replaceChildren(icon(Eye), 'Показать пароль');
  $('show-password').setAttribute('aria-pressed', 'false');
}

function showPassword(password) {
  $('password-value').textContent = password;
  $('password-value').hidden = false;
  $('password-mask').hidden = true;
  $('show-password').replaceChildren(icon(EyeOff), 'Скрыть пароль');
  $('show-password').setAttribute('aria-pressed', 'true');
  passwordTimer = setTimeout(hidePassword, 15000);
}

function cancelConfirmation() {
  confirmation = null;
  $('password-form').reset();
  if ($('password-dialog').open) $('password-dialog').close();
}

function confirmPassword(action) {
  if (!state.entry || $('password-dialog').open) return;
  if (action === 'copy' && !navigator.clipboard) {
    message('detail-message', 'Буфер обмена недоступен.', 'error');
    return;
  }
  confirmation = { action, entryId: state.entry.id };
  $('password-title').textContent = action === 'show' ? 'Показать пароль' : 'Копировать пароль';
  message('password-message');
  $('password-dialog').showModal();
  $('confirm-password').focus();
}

$('show-password').addEventListener('click', () => {
  if ($('password-value').hidden) confirmPassword('show');
  else hidePassword();
});
$('copy-password').addEventListener('click', () => confirmPassword('copy'));
$('confirm-cancel').addEventListener('click', cancelConfirmation);
$('password-dialog').addEventListener('cancel', (event) => {
  event.preventDefault();
  cancelConfirmation();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hidePassword();
    masterVisible(false);
    cancelConfirmation();
  }
});

$('password-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const request = confirmation;
  if (!request) return;
  const body = { master_password: $('confirm-password').value };
  $('confirm-password').value = '';

  void whileBusy(['confirm-submit'], async () => {
    message('password-message', 'Проверяем мастер-пароль…', 'loading');
    const password = api(`/entries/${request.entryId}/password`, { method: 'POST', body })
      .then((result) => {
        if (confirmation !== request) throw new DOMException('Confirmation closed', 'AbortError');
        return result.password;
      });

    try {
      if (request.action === 'show') {
        showPassword(await password);
        message('detail-message');
      } else {
        if (navigator.clipboard.write && window.ClipboardItem) {
          const content = password.then((value) => new Blob([value], { type: 'text/plain' }));
          const item = new ClipboardItem({ 'text/plain': content });
          try {
            await Promise.all([navigator.clipboard.write([item]), password]);
          } catch (error) {
            await password;
            throw error;
          }
        } else {
          await navigator.clipboard.writeText(await password);
        }
        if (confirmation !== request) return;
        message('detail-message', 'Пароль скопирован.');
      }
      cancelConfirmation();
    } catch (error) {
      if (confirmation !== request) return;
      message('password-message', error.name === 'NotAllowedError'
        ? 'Браузер заблокировал копирование.'
        : describeError(error), 'error');
      $('confirm-password').focus();
    }
  });
});

$('delete-entry').addEventListener('click', () => {
  const dialog = $('delete-dialog');
  dialog.returnValue = '';
  dialog.showModal();
});
$('delete-dialog').addEventListener('close', (event) => {
  const id = state.entry?.id;
  if (event.currentTarget.returnValue !== 'delete' || !id) return;
  const navigation = state.navigation;
  void whileBusy(['delete-entry', 'edit-entry'], async () => {
    message('detail-message', 'Удаляем запись…', 'loading');
    try {
      await api(`/entries/${id}`, { method: 'DELETE' });
      if (navigation === state.navigation) await openList('Запись удалена.', id);
    } catch (error) {
      if (navigation === state.navigation) message('detail-message', describeError(error), 'error');
    }
  });
});

function fillDemo() {
  $('auth-user').value = $('demo-login-name').textContent;
  $('auth-password').value = $('demo-login-password').textContent;
  message('auth-message');
}

if (demoMode) {
  $('start-tour').hidden = false;
  async function beginTour() {
    if (state.screen === 'vault' && !await openSecurity()) return;
    const navigation = state.navigation;
    try {
      tour ??= await import('./tour.js');
      if (navigation === state.navigation && state.screen === 'security') tour.start();
    } catch {
      if (navigation === state.navigation) message('security-message', 'Не удалось открыть подсказки. Повторите попытку.', 'error');
    }
  }
  $('start-tour').addEventListener('click', beginTour);
  $('security-tour').addEventListener('click', beginTour);
  $('fill-demo').disabled = false;
  $('fill-demo').addEventListener('click', () => {
    fillDemo();
    $('auth-submit').focus();
  });
  setAuthMode(false);
} else {
  // The standalone API serves the vault at its root, on a separate port from the site.
  if (new URL('.', location.href).pathname === '/' && location.port === '8080') {
    const site = new URL('/', location.href);
    site.port = '4197';
    $('site-home').href = $('home').href = site.href;
  }
  setAuthMode(new URLSearchParams(location.search).get('register') === '1');
}
document.getElementById('auth-form').inert = false;
