import { scoreEntries, isWeak } from './strength.js?v=dae62013';
import { DEMO_PASSWORD } from './credentials.js?v=a1b6f695';

const alphabets = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+',
};
// Synthetic credentials for the resettable demo vault.
const samplePasswords = new Map([
  [1, '123456'],
  [2, 'k7%Q2!vB9#s4Xg8@'],
  [3, 's8B@v2j#H6t5F9!u'],
  [4, 'k7%Q2!vB9#s4Xg8@'],
  [5, 'z4%R8n#U3c!F6qY2'],
]);
let session = null;

async function loadEntries() {
  const response = await fetch(new URL('./demo-entries.json', import.meta.url));
  if (!response.ok) throw new Error('Не удалось загрузить учебные записи.');
  const data = await response.json();
  return new Map(data.map((entry) => [entry.id, { ...entry, password: samplePasswords.get(entry.id) }]));
}

function entryView({ id, service, login, avatar }) {
  return { id, service, login, has_avatar: Boolean(avatar) };
}

function randomIndex(size) {
  const sample = new Uint32Array(1);
  const limit = 2 ** 32 - 2 ** 32 % size;
  do {
    crypto.getRandomValues(sample);
  } while (sample[0] >= limit);
  return sample[0] % size;
}

export function generate({ length, groups }) {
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

function fail(status) {
  throw Object.assign(new Error(`HTTP ${status}`), { status });
}

function updateImages(entry, { images = [], remove_image_ids = [] }) {
  const kept = (entry.images ?? []).filter((image) => !remove_image_ids.includes(image.id));
  if (kept.length + images.length > 3) fail(422);
  return [
    ...kept,
    ...images.map((image) => ({ ...image, id: crypto.randomUUID() })),
  ];
}

function imageBlob(image) {
  const content = Uint8Array.from(atob(image.data), (character) => character.charCodeAt(0));
  return new Blob([content], { type: image.media_type });
}

export async function demoApi(requestPath, method, body, token) {
  const { pathname: path, searchParams } = new URL(requestPath, 'https://demo.invalid');
  if (path === '/auth/login' && method === 'POST') {
    if (body.username.trim().toLowerCase() !== 'demo' || body.master_password !== DEMO_PASSWORD) fail(401);
    session = { token: crypto.randomUUID(), entries: null };
    return { access_token: session.token };
  }
  if (!session || session.token !== token) fail(401);
  const active = session;
  if (path === '/auth/logout' && method === 'POST') {
    session = null;
    return;
  }
  if (path === '/passwords/generate' && method === 'POST') return generate(body);
  if (!active.entries) active.entries = loadEntries();
  let entries;
  try {
    entries = await active.entries;
  } catch (error) {
    active.entries = null;
    throw error;
  }
  if (session !== active) fail(401);

  if (path === '/security') {
    if (method !== 'GET') fail(405);
    const records = [...entries.values()].map(({ id, service, login, password }) => ({ id, service, login, password }));
    const scores = await scoreEntries(records);
    if (session !== active) fail(401);
    const frequency = new Map();
    for (const { password } of records) frequency.set(password, (frequency.get(password) ?? 0) + 1);
    return {
      weak: records.filter((_, index) => isWeak(scores[index])).map(({ id }) => id),
      reused: records.filter(({ password }) => frequency.get(password) > 1).map(({ id }) => id),
    };
  }

  if (path === '/entries') {
    if (method === 'GET') {
      const query = (searchParams.get('q') ?? '').toLocaleLowerCase('ru');
      return [...entries.values()]
        .filter((entry) => [entry.service, entry.login].some((value) => value.toLocaleLowerCase('ru').includes(query)))
        .map(entryView);
    }
    if (method !== 'POST') fail(405);
    const { service, login, password, avatar } = body;
    const entry = { id: crypto.randomUUID(), service, login, password, avatar, images: updateImages({}, body) };
    entries.set(entry.id, entry);
    return entryView(entry);
  }

  const match = /^\/entries\/([^/]+)(?:\/(password|images|avatar)(?:\/([^/]+))?)?$/.exec(path);
  if (!match) fail(404);
  const id = /^\d+$/.test(match[1]) ? Number(match[1]) : match[1];
  const entry = entries.get(id);
  if (!entry) fail(404);
  const [, , resource, imageId] = match;
  if (resource === 'avatar') {
    if (method !== 'GET' || imageId) fail(405);
    if (!entry.avatar) fail(404);
    return imageBlob(entry.avatar);
  }
  if (resource === 'images') {
    if (method !== 'GET') fail(405);
    const images = entry.images ?? [];
    if (!imageId) return images.map(({ id, name }) => ({ id, name }));
    const image = images.find(({ id }) => id === imageId);
    if (!image) fail(404);
    return imageBlob(image);
  }
  if (resource === 'password') {
    if (imageId) fail(404);
    if (method !== 'POST') fail(405);
    if (body?.master_password !== DEMO_PASSWORD) fail(403);
    return { password: entry.password };
  }
  if (method === 'DELETE') {
    entries.delete(id);
    return;
  }
  if (method === 'PUT') {
    const images = updateImages(entry, body);
    const { service, login, password = entry.password, avatar = entry.avatar } = body;
    Object.assign(entry, { service, login, password, avatar, images });
  }
  else if (method !== 'GET') fail(405);
  return entryView(entry);
}
