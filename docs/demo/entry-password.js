// Start the clipboard operation during the click, even when the API reply arrives later.
async function copyPassword(password) {
  if (navigator.clipboard.write && window.ClipboardItem) {
    const text = password.then(value => new Blob([value], { type: 'text/plain' }));
    const item = new ClipboardItem({ 'text/plain': text });
    await Promise.all([text, navigator.clipboard.write([item])]);
  } else {
    await navigator.clipboard.writeText(await password);
  }
}

export function bindEntryPassword({ state, api, renderToggle, onCopy, onMessage, describeError }) {
  const mask = document.getElementById('password-mask');
  const value = document.getElementById('password-value');
  const toggle = document.getElementById('show-password');
  const copy = document.getElementById('copy-password');
  let timer;
  let pending;

  function display(password) {
    clearTimeout(timer);
    const visible = password !== undefined;
    value.textContent = password ?? '';
    value.hidden = !visible;
    mask.hidden = visible;
    toggle.setAttribute('aria-pressed', String(visible));
    renderToggle(toggle, visible, visible ? 'Скрыть пароль' : 'Показать пароль');
    if (visible) timer = setTimeout(hide, 15000);
  }

  function hide() {
    // Invalidate a late reply even if the same entry is reopened.
    pending = null;
    toggle.removeAttribute('aria-busy');
    copy.removeAttribute('aria-busy');
    display();
  }

  async function request(button) {
    if (pending || document.hidden || !state.token || state.screen !== 'detail' || !state.entry) return;
    if (button === copy && !navigator.clipboard) {
      onMessage('Буфер обмена недоступен.');
      return;
    }

    const current = Symbol();
    pending = current;
    button.setAttribute('aria-busy', 'true');
    onMessage();
    const password = api(`/entries/${state.entry.id}/password`, { method: 'POST' }).then(result => {
      if (current !== pending || document.hidden) throw new DOMException('Entry closed', 'AbortError');
      return result.password;
    });

    try {
      if (button === copy) {
        await copyPassword(password);
        if (current === pending) onCopy(copy);
      } else {
        const secret = await password;
        if (current !== pending) return;
        if (document.activeElement === mask) toggle.focus({ preventScroll: true });
        display(secret);
      }
    } catch (error) {
      if (current !== pending || document.hidden) return;
      onMessage(error.name === 'NotAllowedError' ? 'Браузер заблокировал копирование.' : describeError(error));
    } finally {
      if (current === pending) {
        pending = null;
        button.removeAttribute('aria-busy');
      }
    }
  }

  mask.addEventListener('click', () => void request(toggle));
  toggle.addEventListener('click', () => value.hidden ? void request(toggle) : hide());
  copy.addEventListener('click', () => void request(copy));
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  window.addEventListener('pagehide', hide);
  return hide;
}
