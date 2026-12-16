import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_PASSWORD } from '../../../docs/demo/credentials.js';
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
