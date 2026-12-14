import assert from 'node:assert/strict';
import test from 'node:test';
import { createSearch } from '../../../docs/demo/entry-search.js';

const mail = { service: 'Почта', login: 'alex@example.com' };
const portal = { service: 'Учебный портал', login: 'student.demo' };
const other = { service: 'Форум', login: 'reader.demo' };
const entries = [mail, portal, other];
const search = createSearch(entries);

test('empty query restores the complete list in vault order', () => {
  assert.deepEqual(search(''), entries);
  assert.deepEqual(search('.demo'), [portal, other]);
});

test('a missing letter is accepted in a service name or login', () => {
  assert.deepEqual(search('ПЧТА'), [mail]);
  assert.deepEqual(search('student.dmo'), [portal]);
});

test('literal matches take priority, including on short queries', () => {
  const exact = { service: 'Пчта', login: 'test' };
  assert.deepEqual(createSearch([...entries, exact])('пчта'), [exact]);
  assert.deepEqual(search('пч'), []);
});

test('fields outside the service and login never match', () => {
  const find = createSearch([{ ...other, id: 'hidden-record-id', note: 'private-note' }]);
  assert.deepEqual(find('hidden-record-id'), []);
  assert.deepEqual(find('private-note'), []);
});
