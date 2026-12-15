// Keep the same buttons during a search or a deletion. Only animate rows
// visible on screen, using the distance from their previous positions.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const animations = new Set();

function animate(row, frames, options, done) {
  const animation = row.animate(frames, options);
  animations.add(animation);
  const end = () => {
    animations.delete(animation);
    done?.();
  };
  animation.finished.then(end, end);
}

export function stopListMotion() {
  for (const animation of animations) animation.cancel();
  animations.clear();
}
reduced.addEventListener('change', stopListMotion);

export function updateRows(list, ordered, removedId) {
  const old = Array.from(list.querySelectorAll('li:not([inert])'));
  const keep = new Set(ordered);
  const moving = !reduced.matches && !!Element.prototype.animate;
  const before = new Map();
  if (moving) {
    for (const row of old) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom >= 0 && rect.top < innerHeight) before.set(row, rect.top);
    }
  }

  const departing = old.find(row => row.firstElementChild.dataset.entryId === removedId);
  const top = departing?.offsetTop;
  const height = departing?.getBoundingClientRect().height;
  // With an unchanged search result, all following rows move the same distance.
  // A fuzzy search can reveal other matches, so keep the full FLIP path for that case.
  const closingGap = departing && old.length === ordered.length + 1 &&
    old.filter(row => row !== departing).every((row, i) => row === ordered[i]);
  const ease = 'cubic-bezier(.22,1,.36,1)';
  for (const row of old) {
    if (keep.has(row)) continue;
    if (row !== departing || !before.has(row)) {
      row.remove();
      continue;
    }
    // This is the original row, not a clone. It no longer takes up space
    // and cannot receive another click while the server-confirmed exit plays.
    row.inert = true;
    row.style.top = top + 'px';
    animate(row, [{opacity: 1}, {opacity: 0, transform: 'translateX(-12px) scale(.98)'}],
      {duration: 210, easing: ease, fill: 'forwards'}, () => row.remove());
  }

  let cursor = list.firstElementChild;
  for (const row of ordered) {
    while (cursor?.inert) cursor = cursor.nextElementSibling;
    if (row === cursor) cursor = cursor.nextElementSibling;
    else list.insertBefore(row, cursor);
  }
  if (!moving) return;
  if (closingGap) {
    for (const row of ordered.slice(old.indexOf(departing))) {
      if (!before.has(row)) continue;
      animate(row, [{transform: `translateY(${height}px)`}, {transform: 'none'}],
        {duration: 235, delay: 40, easing: ease, fill: 'backwards'});
    }
    return;
  }
  const positions = ordered.map(row => row.getBoundingClientRect());
  ordered.forEach((row, i) => {
    const {top, bottom} = positions[i];
    if (bottom < 0 || top > innerHeight) return;
    if (!before.has(row)) {
      animate(row, [{opacity: 0, transform: 'translateY(6px)'}, {opacity: 1, transform: 'none'}],
        {duration: 210, delay: Math.min(i, 4) * 22, easing: ease, fill: 'backwards'});
    } else {
      const delta = before.get(row) - top;
      if (Math.abs(delta) < .5) return;
      animate(row, [{transform: `translateY(${delta}px)`}, {transform: 'none'}],
        {duration: departing ? 235 : 180, delay: departing ? 40 : 0, easing: ease, fill: 'backwards'});
    }
  });
}
