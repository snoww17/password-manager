export function bindEditorPassword({ api, setVisible, onChange = () => {} }) {
  const input = document.getElementById('entry-password');
  const toggle = document.getElementById('show-input');
  const hint = document.getElementById('entry-hint');
  const newEntryHint = hint.textContent;
  let pending;
  let edited = false;
  let timer;

  function hide() {
    clearTimeout(timer);
    setVisible(false);
  }

  function clear() {
    pending = null;
    edited = false;
    input.value = '';
    toggle.disabled = false;
    hint.textContent = newEntryHint;
    hide();
  }

  function changed() {
    // Typing or generating a replacement takes precedence over a delayed response.
    pending = null;
    edited = true;
    toggle.disabled = false;
    if (!input.required) {
      hint.textContent = input.value
        ? 'Новый пароль заменит текущий после сохранения.'
        : 'Если оставить поле пустым, сохранится текущий пароль.';
    }
    onChange();
  }

  async function open(entry) {
    clear();
    input.required = !entry;
    if (!entry) {
      onChange();
      return;
    }

    const request = Symbol();
    pending = request;
    toggle.disabled = true;
    hint.textContent = 'Загружаем текущий пароль…';
    onChange();
    try {
      const { password } = await api(`/entries/${entry.id}/password`, { method: 'POST' });
      if (pending !== request) return;
      input.value = password;
      hint.textContent = 'Чтобы сменить пароль, введите новый или сгенерируйте его.';
    } catch {
      if (pending !== request) return;
      hint.textContent = 'Пароль не загрузился. Оставьте поле пустым, чтобы сохранить текущий пароль.';
    }
    pending = null;
    toggle.disabled = false;
    onChange();
  }

  toggle.addEventListener('click', () => {
    if (input.type === 'text') return hide();
    setVisible(true);
    timer = setTimeout(hide, 15000);
  });
  input.addEventListener('input', changed);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  window.addEventListener('pagehide', hide);

  return {
    open, clear,
    replace(password) {
      input.value = password;
      changed();
    },
    applyTo(body) {
      if (input.required || (edited && input.value)) body.password = input.value;
    },
  };
}
