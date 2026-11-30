const alphabets = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+',
};
let entries = null;
let nextId = 1;

async function loadEntries() {
  const response = await fetch(new URL('./demo-entries.json', import.meta.url));
  if (!response.ok) throw new Error('Demo data unavailable');
  const data = await response.json();
  entries = new Map(data.map((entry) => [entry.id, { ...entry, password: `ExampleOnly-${entry.id}!` }]));
  nextId = Math.max(0, ...entries.keys()) + 1;
}

function entryView({ id, service, login }) {
  return { id, service, login };
}

function randomIndex(size) {
  const sample = new Uint32Array(1);
  const limit = 2 ** 32 - 2 ** 32 % size;
  do {
    crypto.getRandomValues(sample);
  } while (sample[0] >= limit);
  return sample[0] % size;
}

function generate({ length, groups }) {
  const chosen = groups.map((group) => alphabets[group]);
  const combined = chosen.join('');
  const characters = chosen.map((alphabet) => alphabet[randomIndex(alphabet.length)]);
  while (characters.length < length) characters.push(combined[randomIndex(combined.length)]);
  for (let i = characters.length - 1; i > 0; i--) {
    const selected = randomIndex(i + 1);
    [characters[i], characters[selected]] = [characters[selected], characters[i]];
  }
  return { password: characters.join('') };
}

export async function demoApi(requestPath, method, body) {
  const { pathname: path, searchParams } = new URL(requestPath, 'https://demo.invalid');
  if (path === '/auth/logout') return;
  if (path === '/passwords/generate') return generate(body);
  if (!entries) await loadEntries();

  if (path === '/entries') {
    if (method === 'GET') {
      const query = (searchParams.get('q') ?? '').toLocaleLowerCase('ru');
      return [...entries.values()]
        .filter((entry) => [entry.service, entry.login].some((value) => value.toLocaleLowerCase('ru').includes(query)))
        .map(entryView);
    }
    const entry = { id: nextId++, ...body };
    entries.set(entry.id, entry);
    return entryView(entry);
  }

  const id = Number(path.split('/')[2]);
  const entry = entries.get(id);
  if (!entry) throw Object.assign(new Error('Entry unavailable'), { status: 404 });
  if (path.endsWith('/password')) return { password: entry.password };
  if (method === 'DELETE') {
    entries.delete(id);
    return;
  }
  if (method === 'PUT') Object.assign(entry, body);
  return entryView(entry);
}
