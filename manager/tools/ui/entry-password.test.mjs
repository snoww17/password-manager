import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_PASSWORD } from '../../../docs/demo/credentials.js';
import { bindEditorPassword } from '../../../docs/demo/editor-password.js';
import { demoApi as demo } from '../../../docs/demo/demo.js';
import { demoApi as classic } from '../../../docs/classic/demo.js';

for (const [edition, api] of Object.entries({ demo, classic })) {
  test(`${edition}: only an active session can request an individual password`, async t => {
    t.mock.method(globalThis, 'fetch', async () => Response.json([
      { id: 1, service: 'Почта', login: 'test@example.com' },
    ]));
    const path = '/entries/1/password';
    await assert.rejects(api(path, 'POST'), { status: 401 });
    const { access_token: token } = await api('/auth/login', 'POST', {
      username: 'demo', master_password: DEMO_PASSWORD,
    });
    const list = await api('/entries', 'GET', undefined, token);
    const entry = await api('/entries/1', 'GET', undefined, token);
    assert.ok(!('password' in list[0]));
    assert.ok(!('password' in entry));
    await assert.rejects(api(path, 'GET', undefined, token), { status: 405 });
    const result = await api(path, 'POST', undefined, token);
    assert.ok(result.password.length > 0);
    await api('/auth/logout', 'POST', undefined, token);
    await assert.rejects(api(path, 'POST', undefined, token), { status: 401 });
  });
}

function editorFixture(t, api) {
  const input = new EventTarget();
  const toggle = new EventTarget();
  const fields = { 'entry-password': input, 'show-input': toggle, 'entry-hint': { textContent: '' } };
  globalThis.document = Object.assign(new EventTarget(), { getElementById: id => fields[id] });
  globalThis.window = new EventTarget();
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  const editor = bindEditorPassword({
    api,
    setVisible: visible => { input.type = visible ? 'text' : 'password'; },
  });
  function payload() {
    const body = {};
    editor.applyTo(body);
    return body;
  }
  return { editor, input, toggle, payload };
}

test('editing starts masked and only submits a replacement password', async t => {
  const api = t.mock.fn(async () => ({ password: 'original' }));
  const { editor, input, toggle, payload } = editorFixture(t, api);
  await editor.open({ id: 7 });
  assert.deepEqual(api.mock.calls[0].arguments, ['/entries/7/password', { method: 'POST' }]);
  assert.equal(input.value, 'original');
  assert.equal(input.type, 'password');
  assert.deepEqual(payload(), {});
  toggle.dispatchEvent(new Event('click'));
  assert.equal(input.type, 'text');
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(input.type, 'password');
  input.value = 'replacement';
  input.dispatchEvent(new Event('input'));
  assert.deepEqual(payload(), { password: 'replacement' });
  input.value = '';
  input.dispatchEvent(new Event('input'));
  assert.deepEqual(payload(), {});
  editor.replace('generated');
  assert.deepEqual(payload(), { password: 'generated' });
  editor.clear();
  assert.equal(input.value, '');
  await editor.open(null);
  assert.equal(input.required, true);
  assert.equal(api.mock.callCount(), 1);
});

test('a late password cannot overwrite input or reappear after leaving the editor', async t => {
  const { editor, input, payload } = editorFixture(t, async () => ({ password: 'old' }));
  const loading = editor.open({ id: 1 });
  input.value = 'typed';
  input.dispatchEvent(new Event('input'));
  await loading;
  assert.equal(input.value, 'typed');
  const generating = editor.open({ id: 1 });
  editor.replace('generated');
  await generating;
  assert.deepEqual(payload(), { password: 'generated' });
  const closing = editor.open({ id: 1 });
  editor.clear();
  await closing;
  assert.equal(input.value, '');
  assert.deepEqual(payload(), {});
});

test('a failed password request still allows changes to the login alone', async t => {
  const { editor, input, toggle, payload } = editorFixture(t, async () => { throw new Error('offline'); });
  await editor.open({ id: 2 });
  assert.equal(input.value, '');
  assert.equal(toggle.disabled, false);
  assert.deepEqual(payload(), {});
});
