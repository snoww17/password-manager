const input = document.getElementById('entry-images');
const pickerList = document.getElementById('image-picker-list');
const pickerMessage = document.getElementById('image-message');
const gallery = document.getElementById('detail-images');
const galleryList = document.getElementById('detail-image-list');
const galleryMessage = document.getElementById('detail-images-message');
const viewer = document.getElementById('image-viewer');
const viewerTitle = document.getElementById('image-viewer-title');
const viewerPhoto = document.getElementById('image-viewer-photo');

const MAX_IMAGES = 3;
const MAX_BYTES = 5 * 1024 * 1024;
const FORMATS = ['image/jpeg', 'image/png', 'image/webp'];
const galleryUrls = [];
let available = [];
let selected = [];
let removed = new Set();

function status(element, text = '', type = 'error') {
  element.textContent = text;
  element.dataset.type = type;
  element.hidden = !text;
}

viewer.addEventListener('close', () => {
  if (!viewer.open) viewerPhoto.removeAttribute('src');
});

export function clearDetailImages() {
  if (viewer.open) viewer.close();
  viewerPhoto.removeAttribute('src');
  for (const url of galleryUrls.splice(0)) URL.revokeObjectURL(url);
  galleryList.replaceChildren();
  status(galleryMessage);
  gallery.hidden = true;
}

export async function showDetailImages(api, id, active) {
  try {
    const images = await api(`/entries/${id}/images`);
    if (!active() || !images.length) return;
    gallery.hidden = false;
    status(galleryMessage, 'Загружаем фотографии…', 'loading');
    const photos = await Promise.allSettled(images.map(
      (image) => api(`/entries/${id}/images/${image.id}`, { binary: true }),
    ));
    if (!active()) return;

    photos.forEach((result, index) => {
      if (result.status !== 'fulfilled' || !FORMATS.includes(result.value.type)) return;
      const name = images[index].name;
      const url = URL.createObjectURL(result.value);
      galleryUrls.push(url);
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'photo-preview';
      button.setAttribute('aria-label', `Открыть фотографию ${name}`);
      const photo = document.createElement('img');
      photo.src = url;
      photo.alt = name;
      button.append(photo);
      button.addEventListener('click', () => {
        viewerTitle.textContent = name;
        viewerPhoto.alt = name;
        viewerPhoto.src = url;
        viewer.showModal();
      });
      item.append(button);
      galleryList.append(item);
    });

    status(galleryMessage, galleryUrls.length === images.length ? '' : 'Не удалось открыть часть фотографий.');
  } catch {
    if (!active()) return;
    gallery.hidden = false;
    status(galleryMessage, 'Не удалось загрузить фотографии. Откройте запись заново.');
  }
}

function pickerRow(name, preview, discard) {
  const item = document.createElement('li');
  if (preview) {
    const photo = document.createElement('img');
    photo.src = preview;
    photo.alt = '';
    item.append(photo);
  }
  const label = document.createElement('span');
  label.textContent = name;
  const remove = document.createElement('button');
  remove.className = 'button button-small button-quiet';
  remove.type = 'button';
  remove.textContent = 'Убрать';
  remove.setAttribute('aria-label', `Убрать фотографию ${name}`);
  remove.addEventListener('click', () => {
    discard();
    status(pickerMessage);
    renderPicker();
    input.focus();
  });
  item.append(label, remove);
  return item;
}

function renderPicker() {
  const stored = available.filter((image) => !removed.has(image.id));
  const pending = selected.map(({ file, url }) => pickerRow(file.name, url, () => {
    URL.revokeObjectURL(url);
    selected = selected.filter((item) => item.url !== url);
  }));
  pickerList.replaceChildren(
    ...stored.map((image) => pickerRow(image.name, null, () => removed.add(image.id))),
    ...pending,
  );
}

export function clearImagePicker() {
  for (const image of selected) URL.revokeObjectURL(image.url);
  available = [];
  selected = [];
  removed = new Set();
  input.value = '';
  input.disabled = false;
  pickerList.replaceChildren();
  status(pickerMessage);
}

export async function openImagePicker(api, id, active) {
  clearImagePicker();
  if (!id) return;
  input.disabled = true;
  try {
    const images = await api(`/entries/${id}/images`);
    if (!active()) return;
    available = images;
    renderPicker();
    input.disabled = false;
  } catch {
    if (active()) status(pickerMessage, 'Не удалось загрузить список фотографий. Откройте форму заново.');
  }
}

input.addEventListener('change', () => {
  const files = [...input.files];
  input.value = '';
  if (!files.length) return;
  if (files.some((file) => !FORMATS.includes(file.type) || !file.size)) {
    status(pickerMessage, 'Выберите изображение JPG, PNG или WebP.');
    return;
  }
  if (files.some((file) => file.size > MAX_BYTES)) {
    status(pickerMessage, 'Размер каждого изображения должен быть не больше 5 МБ.');
    return;
  }
  if (available.length - removed.size + selected.length + files.length > MAX_IMAGES) {
    status(pickerMessage, 'Можно прикрепить не больше 3 изображений.');
    return;
  }
  selected.push(...files.map((file) => ({ file, url: URL.createObjectURL(file) })));
  renderPicker();
  status(pickerMessage);
});

function encodeFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve({
      name: file.name,
      media_type: file.type,
      data: reader.result.split(',')[1],
    }), { once: true });
    reader.addEventListener('error', () => reject(Object.assign(
      new Error('Не удалось прочитать файл.'), { status: 422, detail: 'Не удалось прочитать файл.' },
    )), { once: true });
    reader.readAsDataURL(file);
  });
}

export async function imageChanges() {
  const removeIds = [...removed];
  const images = await Promise.all(selected.map(({ file }) => encodeFile(file)));
  const changes = {};
  if (images.length) changes.images = images;
  if (removeIds.length) changes.remove_image_ids = removeIds;
  return changes;
}
