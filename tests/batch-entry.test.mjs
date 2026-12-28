import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeed } from '../src/domain.ts';
import { appendBatchEntries } from '../src/batchEntry.ts';

const options = { type: 'income', bookId: '', date: '2026-12-27', occasion: '同学聚会', method: '微信', allowDuplicates: false };

test('batch records validate together and reuse matching contacts and daily books', () => {
  const store = createSeed();
  const originalEntries = store.entries.length;
  const next = appendBatchEntries(store, options, [
    { id: 'a', name: '批量测试甲', relation: '同事', amount: '123.45' },
    { id: 'b', name: '批量测试乙', relation: '亲戚', amount: '200' },
  ]);
  assert.equal(next.entries.length, originalEntries + 2);
  assert.deepEqual(next.entries.slice(-2).map(row => row.amount), [12345, 20000]);
  assert.deepEqual(next.entries.slice(-2).map(row => next.contacts.find(person => person.id === row.contactId).name), ['批量测试甲', '批量测试乙']);
  assert.equal(new Set(next.entries.slice(-2).map(row => row.bookId)).size, 1);
  assert.equal(store.entries.length, originalEntries, 'a batch does not mutate the caller’s store');
  assert.ok(next.relations.includes('亲戚'));
});

test('batch errors identify the invalid row and never return a partially changed store', () => {
  const store = createSeed();
  const original = JSON.stringify(store);
  assert.throws(() => appendBatchEntries(store, options, [
    { id: 'a', name: '正常姓名', relation: '其他', amount: '100' },
    { id: 'b', name: '无效姓名', relation: '其他', amount: '0' },
  ]), /第 2 行/);
  assert.equal(JSON.stringify(store), original);
});

test('batch prevents duplicate people within one batch and existing duplicate entries until acknowledged', () => {
  const store = createSeed();
  assert.throws(() => appendBatchEntries(store, options, [
    { id: 'a', name: '重复测试', relation: '其他', amount: '100' },
    { id: 'b', name: '重复测试', relation: '其他', amount: '200' },
  ]), /在本批已存在/);
  const contact = store.contacts.find(person => person.name === '张明');
  const prior = store.entries.find(entry => entry.contactId === contact.id && entry.type === 'income');
  assert.ok(prior);
  const duplicateOptions = { ...options, date: prior.date, occasion: prior.occasion };
  const duplicateRow = { id: 'c', name: contact.name, relation: contact.relation, amount: String(prior.amount / 100) };
  assert.throws(() => appendBatchEntries(store, duplicateOptions, [duplicateRow]), /确认允许重复/);
  assert.equal(appendBatchEntries(store, { ...duplicateOptions, allowDuplicates: true }, [duplicateRow]).entries.length, store.entries.length + 1);
});
