import { pinyin } from 'pinyin-pro';
import type { Contact, Entry } from './domain';

export function contactInitial(name: string) {
  const initials = pinyin(name.trim(), { pattern: 'first', toneType: 'none', type: 'array' }) as string[];
  const first = initials.join('').match(/[a-z]/i)?.[0]?.toUpperCase();
  return first && /^[A-Z]$/.test(first) ? first : '#';
}

export function contactSearchKey(contact: Contact) {
  const initials = pinyin(contact.name, { pattern: 'first', toneType: 'none' }).replace(/\s/g, '');
  const romanized = pinyin(contact.name, { toneType: 'none' }).replace(/\s/g, '');
  return `${contact.name} ${contact.relation} ${contact.phone} ${contact.note} ${initials} ${romanized}`.toLocaleLowerCase();
}

export function contactBalance(entries: Entry[], contactId: string, repayments: { contactId: string; amount: number }[] = []) {
  const mine = entries.filter(e => e.contactId === contactId);
  const received = mine.filter(e => e.type === 'income').reduce((sum, e) => sum + e.amount, 0);
  const gifted = mine.filter(e => e.type === 'expense').reduce((sum, e) => sum + e.amount, 0);
  const grossBalance = received - gifted;
  const repaid = repayments.filter(r => r.contactId === contactId).reduce((sum, r) => sum + r.amount, 0);
  const balance = grossBalance > 0 ? grossBalance - repaid : grossBalance;
  return { received, gifted, grossBalance, repaid, balance, remaining: Math.max(0, balance), relation: balance > 0 ? 'owes-them' as const : balance < 0 ? 'owes-me' as const : 'even' as const };
}

