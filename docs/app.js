import { demoMode } from './config.js';

const $ = (id) => document.getElementById(id);
const screens = ['auth', 'vault', 'detail', 'editor'];
const state = {
  token: null,
  screen: 'auth',
  navigation: 0,
  entries: null,
  entry: null,
  editing: null,
  register: false,
  listRequest: 0,
};
let searchTimer;
const demoApi = demoMode ? (await import('./demo.js')).demoApi : null;

class ApiError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

async function api(path, { method = 'GET', body, authenticated = true } = {}) {
  if (demoApi) return demoApi(path, method, body);

  const token = state.token;
  const headers = { Accept: 'application/json' };
  if (authenticated && token) headers.Authorization = `Bearer ${token}`;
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

  if (response.status === 401 && authenticated && token && state.token === token) {
    resetSession('Сессия завершилась. Войдите снова.');
  }
  if (!response.ok) throw new ApiError(response.status);
  return response.status === 204 ? undefined : response.json();
}

function describeError(error) {
  switch (error.status) {
    case 401: return 'Проверьте имя пользователя и мастер-пароль.';
    case 404: return 'Запись не найдена. Вернитесь к списку.';
    case 409: return 'Не удалось выполнить действие из-за конфликта данных.';
    case 422: return 'Проверьте введённые данные.';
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
  if (state.screen === 'editor' && screen !== 'editor') {
    $('entry-form').reset();
    setPasswordVisible(false);
  }
  clearTimeout(searchTimer);
  state.screen = screen;
  state.navigation += 1;
  for (const id of screens) $(id).hidden = id !== screen;
  $(`${screen}-title`).focus();
  window.scrollTo(0, 0);
  return state.navigation;
}

function resetSession(info = '') {
  state.token = null;
  state.entries = null;
  state.entry = null;
  state.editing = null;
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
  if (!demoMode) setAuthMode(false);
  show('auth');
  message('global-message', info);
}

function setAuthMode(register) {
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
  $('auth-form').reset();
  message('auth-message');
  message('global-message');
  $('username').textContent = username;
  $('account').hidden = false;
  await openList();
}

async function openList(notice = '') {
  state.entry = null;
  show('vault');
  await loadEntries(notice);
}

function entryButton(entry, position) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'entry-button';
  button.dataset.entryId = entry.id;

  const icon = document.createElement('span');
  icon.className = 'entry-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.dataset.color = position % 4;
  icon.textContent = entry.service.split(/\s+/).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase();

  const info = document.createElement('span');
  info.className = 'entry-info';
  const name = document.createElement('span');
  name.className = 'entry-name';
  name.textContent = entry.service;
  const login = document.createElement('span');
  login.className = 'entry-login';
  login.textContent = entry.login;
  info.append(name, login);

  const arrow = document.createElement('span');
  arrow.className = 'entry-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '›';
  button.append(icon, info, arrow);
  item.append(button);
  return item;
}

function renderEntries() {
  const entries = state.entries ?? [];
  const query = $('search').value.trim();
  $('entries').replaceChildren(...entries.map(entryButton));
  $('count').textContent = state.entries ? `Записей: ${entries.length}` : '';
  $('empty').hidden = !state.entries || entries.length > 0;
  $('empty').textContent = query ? 'По вашему запросу ничего не найдено.' : 'Записей пока нет. Добавьте первую.';
}

async function loadEntries(notice = '') {
  const request = ++state.listRequest;
  const navigation = state.navigation;
  state.entries = null;
  renderEntries();
  $('retry').hidden = true;
  $('entries').setAttribute('aria-busy', 'true');
  message('list-message', 'Загружаем записи…', 'loading');
  try {
    const query = $('search').value.trim();
    const path = query ? `/entries?${new URLSearchParams({ q: query })}` : '/entries';
    const entries = await api(path);
    if (request !== state.listRequest || navigation !== state.navigation) return;
    state.entries = entries;
    renderEntries();
    message('list-message', notice);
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
  } catch (error) {
    if (navigation === state.navigation) message('detail-message', describeError(error), 'error');
  }
}

function setPasswordVisible(visible) {
  $('entry-password').type = visible ? 'text' : 'password';
  $('show-input').setAttribute('aria-pressed', String(visible));
  $('show-input').textContent = visible ? 'Скрыть' : 'Показать';
}

function openEditor(entry = null) {
  state.editing = entry;
  $('entry-form').reset();
  $('generator').open = false;
  setPasswordVisible(false);
  $('editor-title').textContent = entry ? 'Редактирование записи' : 'Новая запись';
  $('editor-back-label').textContent = entry ? 'К записи' : 'К списку';
  $('service').value = entry?.service ?? '';
  $('login').value = entry?.login ?? '';
  $('entry-password').required = !entry;
  $('entry-hint').textContent = entry
    ? 'Оставьте поле пустым, чтобы сохранить текущий пароль.'
    : 'Введите пароль или создайте его при помощи генератора.';
  message('editor-message');
  message('generator-message');
  show('editor');
}

function leaveEditor() {
  return state.editing ? openDetail(state.editing.id) : openList();
}

$('auth-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.currentTarget));
  const register = state.register;
  const navigation = state.navigation;

  void whileBusy(['auth-submit', 'auth-toggle'], async () => {
    message('auth-message', register ? 'Создаём аккаунт…' : 'Проверяем данные…', 'loading');
    try {
      if (register) await api('/auth/register', { method: 'POST', body, authenticated: false });
      const session = await api('/auth/login', { method: 'POST', body, authenticated: false });
      if (navigation === state.navigation) await openVault(body.username.trim().toLowerCase(), session.access_token);
    } catch (error) {
      if (navigation !== state.navigation) return;
      message('auth-message', register && error.status === 409
        ? 'Это имя пользователя уже занято.'
        : describeError(error), 'error');
    }
  });
});

$('auth-toggle').addEventListener('click', () => {
  setAuthMode(!state.register);
  $('auth-user').focus();
});
$('logout').addEventListener('click', () => {
  const logout = api('/auth/logout', { method: 'POST' });
  resetSession();
  void logout.catch(() => {});
});
$('home').addEventListener('click', (event) => {
  event.preventDefault();
  if (state.token) void openList();
  else $('auth-title').focus();
});
$('new-entry').addEventListener('click', () => openEditor());
$('search').addEventListener('input', () => {
  state.listRequest += 1;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void loadEntries(), 180);
});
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
      message('generator-message', 'Пароль подставлен в поле формы.');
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
      const saved = await api(editing ? `/entries/${editing.id}` : '/entries', {
        method: editing ? 'PUT' : 'POST',
        body,
      });
      if (navigation === state.navigation) {
        await openDetail(saved.id, editing ? 'Изменения сохранены.' : 'Запись добавлена.');
      }
    } catch (error) {
      if (navigation === state.navigation) message('editor-message', describeError(error), 'error');
    }
  });
});

$('copy-password').addEventListener('click', () => {
  const navigation = state.navigation;
  const id = state.entry?.id;
  if (!id) return;
  if (!navigator.clipboard) {
    message('detail-message', 'Буфер обмена недоступен в этом браузере или на этом адресе.', 'error');
    return;
  }
  void whileBusy(['copy-password'], async () => {
    message('detail-message', 'Получаем пароль…', 'loading');
    try {
      const password = api(`/entries/${id}/password`).then((result) => {
        if (navigation !== state.navigation) throw new DOMException('Screen changed', 'AbortError');
        return result.password;
      });
      if (navigator.clipboard.write && window.ClipboardItem) {
        const item = new ClipboardItem({ 'text/plain': password.then((value) => new Blob([value], { type: 'text/plain' })) });
        try {
          await Promise.all([navigator.clipboard.write([item]), password]);
        } catch (error) {
          await password;
          throw error;
        }
      } else {
        await navigator.clipboard.writeText(await password);
      }
      if (navigation === state.navigation) message('detail-message', 'Пароль скопирован.');
    } catch (error) {
      if (navigation === state.navigation) {
        message('detail-message', error.name === 'NotAllowedError'
          ? 'Браузер не разрешил доступ к буферу обмена.'
          : describeError(error), 'error');
      }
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
      if (navigation === state.navigation) await openList('Запись удалена.');
    } catch (error) {
      if (navigation === state.navigation) message('detail-message', describeError(error), 'error');
    }
  });
});

if (demoMode) {
  $('demo-notice').hidden = false;
  $('auth-form').hidden = true;
  $('auth-title').textContent = 'Демонстрация хранилища';
  $('auth-description').textContent = 'Откройте демо, чтобы посмотреть список, добавить запись и попробовать генератор.';
  $('demo-open').hidden = false;
  $('demo-open').addEventListener('click', () => void openVault('Демо', 'demo'));
}
