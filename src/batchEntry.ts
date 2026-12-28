import { parseMoney, uid, validDate, validateStore, type Direction, type Store } from './domain.ts';

export interface BatchRow { id: string; name: string; relation: string; amount: string }
export interface BatchOptions { type: Direction; bookId: string; date: string; occasion: string; method: string; allowDuplicates: boolean }

/** Validate the entire draft before producing a new store. Nothing is saved on a bad row. */
export function appendBatchEntries(store: Store, options: BatchOptions, draft: BatchRow[]): Store {
  const member = store.members.find(m => m.id === store.activeMember);
  if (!member?.enabled || member.role === 'viewer') throw new Error('当前记账人没有编辑权限');
  if (!validDate(options.date)) throw new Error('请选择有效日期');
  if (!draft.length || draft.length > 200) throw new Error('每批请填写 1～200 条记录');
  const book = store.books.find(b => b.id === options.bookId);
  if (options.bookId && (!book || book.archived || book.type !== options.type)) throw new Error('所选礼簿不可用，请重新选择');
  const seen = new Set<string>();
  const rows = draft.map((row, i) => {
    const name = row.name.trim(), relation = row.relation.trim();
    if (!name || name.length > 100 || !relation || relation.length > 100) throw new Error(`第 ${i + 1} 行：请填写有效姓名和关系`);
    const key = JSON.stringify([name, relation]);
    if (seen.has(key)) throw new Error(`第 ${i + 1} 行：${name}（${relation}）在本批已存在，请合并金额或单独记账`);
    seen.add(key);
    let amount: number;
    try { amount = parseMoney(row.amount); } catch { throw new Error(`第 ${i + 1} 行：金额须大于 0，最多两位小数`); }
    const contact = store.contacts.find(c => c.name === name && c.relation === relation);
    if (!options.allowDuplicates && contact && store.entries.some(e => e.contactId === contact.id && e.type === options.type && e.date === options.date && e.amount === amount && e.occasion === options.occasion)) {
      throw new Error(`第 ${i + 1} 行：${name}已有同日期、事由、金额的记录。请核对后确认允许重复`);
    }
    return { name, relation, amount, contact };
  });
  const next = structuredClone(store);
  let targetBook = next.books.find(b => b.id === options.bookId);
  if (!targetBook) {
    const name = options.type === 'income' ? '日常收礼' : '日常送礼';
    targetBook = next.books.find(b => b.name === name && b.type === options.type && !b.archived);
    if (!targetBook) {
      targetBook = { id: uid(), name, type: options.type, occasion: '其他', date: options.date, note: '', color: options.type === 'income' ? 0 : 4, archived: false };
      next.books.push(targetBook);
    }
  }
  for (const row of rows) {
    let contact = row.contact;
    if (!contact) {
      contact = { id: uid(), name: row.name, relation: row.relation, phone: '', note: '', color: next.contacts.length % 6 };
      next.contacts.push(contact);
    }
    if (!next.relations.includes(row.relation)) next.relations.push(row.relation);
    next.entries.push({ id: uid(), contactId: contact.id, bookId: targetBook.id, type: options.type, amount: row.amount, date: options.date, occasion: options.occasion, method: options.method, note: '', memberId: store.activeMember, createdAt: new Date().toISOString() });
  }
  return validateStore(next);
}
