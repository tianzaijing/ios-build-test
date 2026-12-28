import type { Entry, Store } from './domain.ts';
import { today } from './domain.ts';
export function parseStatsDetail(param: string, store: Store) {
  if (param.startsWith('rel:')) {
    const [encoded, filter] = param.slice(4).split('|');
    let relation = '其他';
    try { relation = decodeURIComponent(encoded); } catch { relation = encoded; }
    return { from: '', to: '', type: filter === 'income' || filter === 'expense' ? filter : '', relation };
  }
  const [from = '', to = '', type = ''] = param.split('|');
  return { from, to, type: type === 'income' || type === 'expense' ? type : '', relation: '' };
}
export function matchesStatsDetail(entry: Entry, param: string, store: Store) {
  const filter = parseStatsDetail(param, store);
  return (!filter.from || entry.date >= filter.from) && (!filter.to || entry.date <= filter.to)
    && (!filter.type || entry.type === filter.type)
    && (!filter.relation || store.contacts.find(c => c.id === entry.contactId)?.relation === filter.relation);
}
export function periodBounds(year: string, month: string) {
  if (year === 'all') return { from: '', to: '' };
  if (!month || month === 'all') return { from: `${year}-01-01`, to: `${year}-12-31` };
  const m = Number(month);
  if (!Number.isInteger(m) || m < 1 || m > 12) return { from: '', to: '' };
  return { from: `${year}-${month.padStart(2, '0')}-01`, to: new Date(Date.UTC(Number(year), m, 0)).toISOString().slice(0, 10) };
}
export function relationRows(store: Store, onlyGifts = false, query = '') {
  const names = new Map(store.contacts.map(c => [c.id, c.relation]));
  return store.relations.map(relation => {
    const entries = store.entries.filter(e => names.get(e.contactId) === relation && (!onlyGifts || e.type === 'income'));
    return { relation, entries, income: entries.filter(e => e.type === 'income').reduce((n, e) => n + e.amount, 0), expense: onlyGifts ? 0 : entries.filter(e => e.type === 'expense').reduce((n, e) => n + e.amount, 0) };
  }).filter(r => r.entries.length && r.relation.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => b.income + b.expense - a.income - a.expense);
}
export function activeYear(store: Store) { return [...new Set([today().slice(0, 4), ...store.entries.map(e => e.date.slice(0, 4))])].sort().reverse(); }
