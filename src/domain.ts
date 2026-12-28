export type Direction = 'income' | 'expense';
export type Page = 'home' | 'books' | 'records' | 'contacts' | 'stats' | 'reminders' | 'scan' | 'family' | 'data' | 'settings' | 'help' | 'mine' | 'account' | 'admin';
export interface Contact { id: string; name: string; relation: string; phone: string; note: string; color: number }
export interface Book { id: string; name: string; type: Direction; occasion: string; date: string; note: string; color: number; archived: boolean }
export interface Entry { id: string; contactId: string; bookId: string; type: Direction; amount: number; date: string; occasion: string; note: string; method: string; memberId: string; createdAt: string }
export interface Settlement { id: string; contactId: string; amount: number; date: string; note: string; createdAt: string }
export interface Reminder { id: string; name: string; date: string; occasion: string; note: string; done: boolean; advance: number }
export interface Member { id: string; name: string; role: 'owner' | 'editor' | 'viewer'; enabled: boolean }
export interface Store {
  version: 1; demo: boolean; contacts: Contact[]; books: Book[]; entries: Entry[]; settlements: Settlement[]; reminders: Reminder[]; members: Member[];
  relations: string[]; occasions: string[]; profile: { name: string; phone: string }; privacy: boolean; activeMember: string; lastBackup: string;
}
export const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export function today() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return `${p.find(x => x.type === 'year')!.value}-${p.find(x => x.type === 'month')!.value}-${p.find(x => x.type === 'day')!.value}`;
}
export function addDays(date: string, days: number) { const d = new Date(`${date}T12:00:00+08:00`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
export const daysUntil = (date: string) => Math.round((new Date(`${date}T00:00:00+08:00`).getTime() - new Date(`${today()}T00:00:00+08:00`).getTime()) / 86400000);
export const money = (amount: number, decimals = false) => (amount / 100).toLocaleString('zh-CN', { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: 2 });
export function parseMoney(raw: string): number {
  if (!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(raw.trim())) throw new Error('请输入有效金额，最多两位小数');
  const value = Math.round(Number(raw) * 100);
  if (value <= 0) throw new Error('礼金金额需要大于 0');
  return value;
}
export const total = (entries: Entry[], type?: Direction) => entries.filter(e => !type || e.type === type).reduce((sum, e) => sum + e.amount, 0);
export function validDate(s: unknown): s is string { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s; }
export function validateStore(value: unknown): Store {
  const source = value as Store & { settlements?: unknown };
  // Backward compatibility: 1.0/1.1 backups predate stand-alone repayment records.
  const s = source && Array.isArray(source.settlements) ? source as Store : { ...source, settlements: [] } as Store;
  if (!s || s.version !== 1 || ![s.books, s.contacts, s.entries, s.reminders, s.members, s.relations, s.occasions].every(Array.isArray)) throw new Error('备份格式不正确，请选择由本应用导出的 JSON 文件');
  const str = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;
  const ids = (a: { id: string }[]) => a.every(x => x && str(x.id, 100) && x.id.length > 0) && new Set(a.map(x => x.id)).size === a.length;
  if (![s.books, s.contacts, s.entries, s.settlements, s.reminders, s.members].every(ids)) throw new Error('备份中存在缺失或重复的编号');
  if (!s.members.some(m => m.role === 'owner' && m.enabled) || !s.members.some(m => m.id === s.activeMember && m.enabled)) throw new Error('备份缺少有效的账本管理员');
  if (!s.contacts.every(c => str(c.name, 100) && c.name.trim() && str(c.relation, 100) && str(c.phone, 100) && str(c.note) && Number.isInteger(c.color))) throw new Error('联系人数据不完整');
  if (!s.books.every(b => str(b.name, 100) && b.name.trim() && ['income', 'expense'].includes(b.type) && validDate(b.date) && str(b.note) && str(b.occasion, 100) && Number.isInteger(b.color) && typeof b.archived === 'boolean')) throw new Error('礼簿数据不完整');
  if (!s.entries.every(e => Number.isSafeInteger(e.amount) && e.amount > 0 && e.amount < 1e10 && validDate(e.date) && str(e.note) && str(e.occasion, 100) && str(e.method, 100) && str(e.createdAt, 100) && s.members.some(m => m.id === e.memberId) && s.contacts.some(c => c.id === e.contactId) && s.books.some(b => b.id === e.bookId && b.type === e.type))) throw new Error('来往记录中存在无效金额、日期或关联');
  if (!s.settlements.every(r => Number.isSafeInteger(r.amount) && r.amount > 0 && r.amount < 1e10 && validDate(r.date) && str(r.note) && str(r.createdAt, 100) && s.contacts.some(c => c.id === r.contactId))) throw new Error('归还登记中存在无效金额、日期或联系人关联');
  if (!s.reminders.every(r => str(r.name, 100) && r.name.trim() && validDate(r.date) && str(r.occasion, 100) && str(r.note) && typeof r.done === 'boolean' && Number.isInteger(r.advance) && r.advance >= 0 && r.advance <= 30)) throw new Error('提醒数据不完整');
  if (!s.members.every(m => str(m.name, 100) && m.name.trim() && ['owner', 'editor', 'viewer'].includes(m.role) && typeof m.enabled === 'boolean')) throw new Error('家庭成员数据不完整');
  if (![...s.relations, ...s.occasions].every(x => str(x, 100) && x.trim()) || !s.relations.length || !s.occasions.length || !str(s.profile?.name, 100) || !str(s.profile?.phone, 100) || typeof s.privacy !== 'boolean' || typeof s.demo !== 'boolean' || !str(s.lastBackup, 100)) throw new Error('设置数据不完整');
  return s;
}
export function emptyStore(): Store {
  return { version: 1, demo: false, books: [], contacts: [], entries: [], settlements: [], reminders: [], members: [{ id: 'owner', name: '我', role: 'owner', enabled: true }], relations: ['亲戚', '朋友', '同事', '同学', '邻里', '其他'], occasions: ['婚礼', '生日', '满月', '乔迁', '升学', '开业', '探望', '白事', '其他'], profile: { name: '拾光', phone: '' }, privacy: false, activeMember: 'owner', lastBackup: '' };
}
export function createSeed(): Store {
  const s = emptyStore(); const year = today().slice(0, 4);
  s.demo = true;
  s.members.push({ id: 'mom', name: '妈妈', role: 'editor', enabled: true });
  s.contacts = [ ['张明','朋友','13800138001'],['李小雨','同事','13800138002'],['王建国','亲戚','13800138003'],['陈晓','同学','13800138004'],['刘芳','邻里','13800138005'],['林晓悦','朋友','13800138006'],['赵伟','同事','13800138007'],['周阿姨','亲戚','13800138008'],['吴佳佳','同学','13800138009'],['徐叔叔','邻里','13800138010'],['孙浩','朋友','13800138011'],['郑佳宁','朋友','13800138012'] ].map(([name,relation,phone], i) => ({ id: `c${i}`, name, relation, phone, note: '', color: i % 6 }));
  s.books = [ ['b1','我们的婚礼','income','婚礼','10-01','0'],['b2','日常人情往来','expense','其他','01-01','4'],['b3','小满的满月礼','income','满月','09-16','2'],['b4','新居乔迁之喜','income','乔迁','06-18','3'],['b5','生日小确幸','income','生日','03-22','1'],['b6','亲友喜事随礼','expense','婚礼','01-01','5'] ].map(([id,name,type,occasion,date,color]) => ({ id, name, type: type as Direction, occasion, date: `${year}-${date}`, note: '', color: Number(color), archived: false }));
  const tuples: [string,string,number,string,string,string][] = [
    ['c0','b1',2000,'10-01','婚礼','新婚快乐，百年好合'],['c1','b1',1000,'10-01','婚礼',''],['c2','b1',5000,'10-01','婚礼','舅舅一家的祝福'],['c3','b1',1000,'10-01','婚礼',''],['c4','b1',600,'10-01','婚礼',''],['c5','b1',2000,'10-01','婚礼',''],['c6','b1',800,'10-01','婚礼',''],['c7','b1',3000,'10-01','婚礼',''],['c8','b1',1000,'10-01','婚礼',''],['c9','b1',1000,'10-01','婚礼',''],['c10','b1',800,'10-01','婚礼',''],['c11','b1',1000,'10-01','婚礼',''],
    ['c0','b2',600,'12-18','生日','张明生日，心意送达'],['c1','b6',1000,'12-16','婚礼','小雨的新婚祝福'],['c2','b2',800,'12-12','探望','探望舅舅'],['c3','b6',600,'11-28','乔迁','新居入伙'],['c5','b2',200,'11-16','生日','生日快乐'],['c6','b6',1000,'11-08','婚礼',''],['c7','b2',500,'08-12','生日',''],['c8','b2',600,'07-06','升学',''],['c9','b6',500,'05-18','开业',''],['c10','b2',200,'03-08','生日',''],['c4','b2',300,'02-16','探望',''],
    ['c0','b3',600,'12-19','满月','给小满的满月红包'],['c2','b3',2000,'09-16','满月',''],['c7','b3',1000,'09-16','满月',''],['c5','b3',600,'09-16','满月',''],['c1','b3',500,'09-16','满月',''],['c9','b4',1000,'06-18','乔迁',''],['c0','b4',800,'06-18','乔迁',''],['c2','b4',2000,'06-18','乔迁',''],['c4','b4',500,'06-18','乔迁',''],['c3','b5',200,'03-22','生日',''],['c5','b5',520,'03-22','生日',''],['c8','b5',200,'03-22','生日','']
  ];
  s.entries = tuples.map(([contactId,bookId,amount,date,occasion,note], i) => ({ id: `e${i}`, contactId, bookId, amount: amount * 100, type: s.books.find(b => b.id === bookId)!.type, date: `${year}-${date}`, occasion, note, method: ['微信','支付宝','现金'][i % 3], memberId: i % 5 === 0 ? 'mom' : 'owner', createdAt: `${year}-${date}T08:00:00Z` }));
  s.reminders = [ { id: 'r1', name: '林晓悦的婚礼', occasion: '婚礼', date: addDays(today(), 3), note: '上午 11:30，记得带上满满的祝福', advance: 1, done: false }, { id: 'r2', name: '妈妈的生日', occasion: '生日', date: addDays(today(), 8), note: '一起吃顿团圆饭', advance: 3, done: false }, { id: 'r3', name: '陈晓乔迁之喜', occasion: '乔迁', date: addDays(today(), 15), note: '周末去新家坐坐', advance: 1, done: false } ];
  return s;
}
