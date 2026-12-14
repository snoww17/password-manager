const input = document.getElementById('entry-avatar');
const preview = document.getElementById('avatar-preview');
const remove = document.getElementById('remove-avatar');
const hint = document.getElementById('avatar-message');
const formats = ['image/jpeg', 'image/png', 'image/webp'];
const urls = new Set();
let previewUrl;
let selection;

export function avatarIcon(service, color = 0) {
  const icon = document.createElement('span');
  icon.className = 'entry-icon';
  icon.dataset.color = color;
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = service.trim().split(/\s+/).slice(0, 2)
    .map((word) => [...word][0]).join('').toUpperCase();
  return icon;
}

export function clearAvatars() {
  for (const url of urls) URL.revokeObjectURL(url);
  urls.clear();
}

export async function showAvatar(api, entry, icon, active) {
  if (!entry?.has_avatar) return;
  try {
    const blob = await api(`/entries/${entry.id}/avatar`, { binary: true });
    if (!active() || !formats.includes(blob.type)) return;
    const url = URL.createObjectURL(blob);
    urls.add(url);
    const image = new Image();
    image.alt = '';
    image.addEventListener('load', () => {
      if (active() && urls.has(url)) icon.replaceChildren(image);
      // Filtering can replace this row many times before leaving the vault.
      if (urls.delete(url)) URL.revokeObjectURL(url);
    }, { once: true });
    image.addEventListener('error', () => {
      if (urls.delete(url)) URL.revokeObjectURL(url);
    }, { once: true });
    image.src = url;
  } catch {
    // The initials remain visible if the image is unavailable.
  }
}

function report(text = '') {
  hint.hidden = !text;
  hint.textContent = text;
}

function clearPreviewUrl() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
}

export function clearAvatarPicker() {
  clearPreviewUrl();
  selection = undefined;
  input.value = '';
  preview.replaceChildren();
  remove.hidden = true;
  report();
}

export function openAvatarPicker(api, entry, active) {
  clearAvatarPicker();
  if (!entry?.has_avatar) return;
  const icon = avatarIcon(entry.service);
  preview.append(icon);
  remove.hidden = false;
  void showAvatar(api, entry, icon, () => active() && selection === undefined);
}

input.addEventListener('change', () => {
  const [file] = input.files;
  input.value = '';
  if (!file) return;
  if (!formats.includes(file.type) || !file.size) {
    report('Выберите изображение JPG, PNG или WebP.');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    report('Размер изображения должен быть не больше 5 МБ.');
    return;
  }
  clearPreviewUrl();
  selection = file;
  previewUrl = URL.createObjectURL(file);
  const image = new Image();
  image.src = previewUrl;
  image.alt = 'Предпросмотр аватарки';
  preview.replaceChildren(image);
  remove.hidden = false;
  report();
});

remove.addEventListener('click', () => {
  clearAvatarPicker();
  selection = null;
  input.focus();
});

export async function avatarChanges() {
  if (selection === undefined) return {};
  if (selection === null) return { avatar: null };
  const file = selection;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve({
      avatar: { name: file.name, media_type: file.type, data: reader.result.split(',')[1] },
    }), { once: true });
    reader.addEventListener('error', () => reject(Object.assign(
      new Error('Не удалось прочитать файл.'), { status: 422, detail: 'Не удалось прочитать файл.' },
    )), { once: true });
    reader.readAsDataURL(file);
  });
}
