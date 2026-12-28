import { addDays, today } from './domain.ts';

export type Period = 'all' | 'month' | 'year' | 'last30';
export function periodRange(period: Period, date = today()) {
  const year = date.slice(0, 4);
  const month = date.slice(0, 7);
  switch (period) {
    case 'month': {
      const next = new Date(`${month}-01T12:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + 1);
      return { from: `${month}-01`, to: addDays(next.toISOString().slice(0, 10), -1) };
    }
    case 'year': return { from: `${year}-01-01`, to: `${year}-12-31` };
    case 'last30': return { from: addDays(date, -29), to: date };
    default: return { from: '', to: '' };
  }
}
