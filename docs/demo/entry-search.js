import { Fuse } from './search.js';

// Keep exact substring matches in vault order. Only suggest similar names
// when there is no literal match, and avoid guessing on one or two letters.
export function createSearch(entries) {
  const fields = entries.map(({ service, login }) => ({ service, login }));
  const normalize = value => value.toLocaleLowerCase('ru');
  let index;
  return query => {
    if (!query) return entries;
    const term = normalize(query);
    const matches = entries.filter(({ service, login }) =>
      normalize(service).includes(term) || normalize(login).includes(term));
    if (matches.length || term.length < 3) return matches;
    index ??= new Fuse(fields, {
      keys: ['service', 'login'], threshold: .34, ignoreLocation: true,
    });
    return index.search(term).map(({ refIndex }) => entries[refIndex]);
  };
}
