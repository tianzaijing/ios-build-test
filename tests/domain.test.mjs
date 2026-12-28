import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, createSeed, emptyStore, parseMoney, today, total, validateStore } from '../src/domain.ts';
import { contactBalance } from '../src/contactIndex.ts';
import { contactInitial, contactSearchKey } from '../src/contactIndex.ts';
import { relationRows } from '../src/statsRange.ts';

test('money is parsed to integer fen without rounding surprises', () => {
  assert.equal(parseMoney('0.01'), 1);
  assert.equal(parseMoney('600'), 60_000);
  assert.equal(parseMoney('123.45'), 12_345);
  assert.equal(parseMoney(' 500 '), 50_000);
  for (const invalid of ['', '0', '-1', '12.999', '1e3', '100000000.00']) assert.throws(() => parseMoney(invalid), Error, invalid);
});

test('demo totals and seeded identity references remain internally consistent', () => {
  const seed = createSeed();
  assert.equal(seed.contacts.length, 12);
  assert.equal(seed.books.length, 6);
  assert.equal(seed.entries.length, 35);
  assert.equal(total(seed.entries, 'income'), seed.entries.filter(e => e.type === 'income').reduce((n,e)=>n+e.amount,0));
  assert.equal(validateStore(structuredClone(seed)).entries.length, seed.entries.length);
  assert.ok(seed.reminders.every(r => r.date >= today()));
});

test('reminder dates advance across month and year boundaries without UTC drift', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('backup validation rejects broken references and invalid ledger transactions', () => {
  const invalid = createSeed();
  invalid.entries[0].contactId = 'missing';
  assert.throws(() => validateStore(invalid), /记录中存在无效/);
  const badDate = createSeed();
  badDate.entries[0].date = '2026-02-31';
  assert.throws(() => validateStore(badDate), /记录中存在无效/);
  assert.doesNotThrow(() => validateStore(emptyStore()));
});

test('repayment offsets remain separate from original entries and cannot exceed the net receivable', () => {
  const state = createSeed();
  const contactId = 'c0';
  const history = state.entries.filter(entry => entry.contactId === contactId);
  const gross = total(history, 'income') - total(history, 'expense');
  state.settlements.push({ id: 'settlement-test', contactId, amount: 500 * 100, date: today(), note: '人工回礼', createdAt: new Date().toISOString() });
  assert.equal(state.entries.length, 35);
  assert.doesNotThrow(() => validateStore(state));
  const balance = contactBalance(state.entries, contactId, state.settlements);
  assert.equal(balance.grossBalance, gross);
  assert.equal(balance.repaid, 500 * 100);
  assert.equal(balance.remaining, gross - 500 * 100);
  assert.equal(contactBalance(state.entries, contactId, state.settlements).relation, 'owes-them');
  const newOutgoing = { ...state.entries.find(entry => entry.contactId === contactId), id: 'later-outgoing', bookId: state.books.find(book => book.type === 'expense').id, type: 'expense', amount: Math.round(gross - 100), date: today() };
  state.entries.push(newOutgoing);
  assert.doesNotThrow(() => validateStore(state), 'a later send-gift entry can change the net balance without deleting earlier repayments');
  assert.equal(contactBalance(state.entries, contactId, state.settlements).relation, 'owes-me');
  state.entries.pop();
  state.settlements[0].amount = gross + 1;
  assert.doesNotThrow(() => validateStore(state), 'past repayment records remain valid when historical gift entries are edited or imported');
});

test('repayment can mark a receivable as settled without mutating the original ledger', () => {
  const state = createSeed();
  const before = JSON.stringify(state.entries);
  const contactId = 'c0';
  const gross = contactBalance(state.entries, contactId).grossBalance;
  state.settlements.push({ id: 'settlement-paid', contactId, amount: gross, date: today(), note: '已全额回礼', createdAt: new Date().toISOString() });
  assert.equal(contactBalance(state.entries, contactId, state.settlements).remaining, 0);
  assert.equal(contactBalance(state.entries, contactId, state.settlements).relation, 'even');
  assert.equal(JSON.stringify(state.entries), before);
  assert.doesNotThrow(() => validateStore(state));
});

test('legacy backup without repayment field is restored without changing original ledger entries', () => {
  const legacy = structuredClone(createSeed());
  const oldEntryCount = legacy.entries.length;
  delete legacy.settlements;
  const restored = validateStore(legacy);
  assert.deepEqual(restored.settlements, []);
  assert.equal(restored.entries.length, oldEntryCount);
});

test('contact initials and pinyin prefixes produce real relationship groups', () => {
  const state = createSeed();
  const chen = state.contacts.find(contact => contact.name === '陈晓');
  assert.equal(contactInitial(chen.name), 'C');
  assert.ok(contactSearchKey(chen).includes('cx'));
  assert.ok(relationRows(state).some(group => group.relation === '同事' && group.entries.length > 0));
});

