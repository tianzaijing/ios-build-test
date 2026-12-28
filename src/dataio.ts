import { uid, today, parseMoney, validDate, type Store, type Entry, type Direction } from './domain';
import { saveFile } from './platform';
export const columns = ['姓名','关系','金额','类型','日期','事由','礼簿','方式','备注'];
export interface ImportRow { name: string; relation: string; amount: number; type: Direction; date: string; occasion: string; book: string; method: string; note: string }
export async function exportExcel(s: Store, entries = s.entries, split = false, filename = '人情来往记录') {
  const ExcelJS = await import('exceljs'); const wb = new ExcelJS.Workbook(); wb.creator = '人情账簿'; wb.created = new Date();
  const groups = split ? s.books.filter(b => entries.some(e => e.bookId === b.id)).map(b => ({ title: b.name, rows: entries.filter(e => e.bookId === b.id) })) : [{ title: '人情来往', rows: entries }];
  if (!groups.length) groups.push({ title: '人情来往', rows: [] });
  for (const [index, group] of groups.entries()) {
    const ws = wb.addWorksheet(`${index + 1} ${group.title.replace(/[\\/*?:\[\]]/g, '')}`.slice(0, 31));
    ws.addRow(columns); ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF56665' } }; ws.getRow(1).height = 28;
    group.rows.forEach(e => { const c = s.contacts.find(c => c.id === e.contactId); const b = s.books.find(b => b.id === e.bookId); ws.addRow([c?.name || '', c?.relation || '', e.amount / 100, e.type === 'income' ? '收礼' : '送礼', e.date, e.occasion, b?.name || '', e.method, e.note]); });
    ws.columns.forEach((col, i) => { col.width = [16,12,16,12,18,14,24,14,40][i]; }); ws.getColumn(3).numFmt = '#,##0.00'; ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: 'A1', to: `I${Math.max(group.rows.length + 1, 1)}` };
  }
  const buffer = await wb.xlsx.writeBuffer(); await saveFile(`${filename}-${today()}.xlsx`, new Uint8Array(buffer), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
export async function exportTemplate() {
  const ExcelJS = await import('exceljs'); const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('导入模板'); ws.addRow(columns); ws.addRow(['张三','朋友',500,'收礼',today(),'婚礼','我的婚礼','微信','请将此示例替换为自己的记录']); ws.columns.forEach(c => c.width = 23); ws.getRow(1).font = { bold: true }; await saveFile('人情账簿-导入模板.xlsx', new Uint8Array(await wb.xlsx.writeBuffer()));
}
export async function readExcel(file: File): Promise<ImportRow[]> {
  if (file.size > 10 * 1024 * 1024) throw new Error('文件不能超过 10MB，请拆分后导入');
  const ExcelJS = await import('exceljs'); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
  const result: ImportRow[] = [];
  for (const ws of wb.worksheets) {
    if (ws.rowCount > 10001) throw new Error('每个文件最多导入 10000 条记录');
    const header = ws.getRow(1); const col = (key: string) => { let n = 0; header.eachCell((cell, i) => { if (cell.text.trim() === key) n = i; }); return n; };
    if (!['姓名','金额','类型','日期'].every(k => col(k))) throw new Error(`工作表「${ws.name}」缺少必填表头，请使用导入模板`);
    for (let i = 2; i <= ws.rowCount; i++) {
      const row = ws.getRow(i); if (!row.hasValues) continue;
      const get = (key: string) => col(key) ? row.getCell(col(key)).text.trim() : '';
      const name = get('姓名'); const direction = get('类型');
      if (!name || name.length > 100) throw new Error(`第 ${i} 行：请填写姓名（最多 100 字）`);
      if (!['收礼','送礼'].includes(direction)) throw new Error(`第 ${i} 行：类型需为「收礼」或「送礼」`);
      let date = get('日期'); const value = row.getCell(col('日期')).value; if (value instanceof Date) date = value.toISOString().slice(0,10);
      if (!validDate(date)) throw new Error(`第 ${i} 行：日期需为 YYYY-MM-DD 格式`);
      let amount: number; try { amount = parseMoney(get('金额').replace(/,/g, '')); } catch { throw new Error(`第 ${i} 行：金额无效，需大于零且最多两位小数`); }
      result.push({ name, amount, date, type: direction === '收礼' ? 'income' : 'expense', relation: get('关系') || '其他', occasion: get('事由') || '其他', book: get('礼簿') || (direction === '收礼' ? '导入收礼簿' : '导入送礼簿'), method: get('方式') || '其他', note: get('备注') });
      if (result.length > 10000) throw new Error('每个文件最多导入 10000 条记录');
    }
  }
  if (!result.length) throw new Error('表格中没有可导入的记录'); return result;
}
export function importRows(s: Store, rows: ImportRow[]): Store {
  const next = structuredClone(s);
  rows.forEach(row => {
    let c = next.contacts.find(c => c.name === row.name && c.relation === row.relation);
    if (!c) { c = { id: uid(), name: row.name, relation: row.relation, phone: '', note: '', color: next.contacts.length % 6 }; next.contacts.push(c); }
    let b = next.books.find(b => b.name === row.book && b.type === row.type);
    if (!b) { b = { id: uid(), name: row.book, type: row.type, occasion: row.occasion, date: row.date, note: '', color: next.books.length % 6, archived: false }; next.books.push(b); }
    if (!next.relations.includes(row.relation)) next.relations.push(row.relation);
    if (!next.occasions.includes(row.occasion)) next.occasions.push(row.occasion);
    next.entries.push({ id: uid(), contactId: c.id, bookId: b.id, type: row.type, amount: row.amount, date: row.date, occasion: row.occasion, method: row.method, note: row.note, memberId: next.activeMember, createdAt: new Date().toISOString() });
  });
  return next;
}
export function readVCard(text: string) {
  const unfolded = text.replace(/\r?\n[ \t]/g, ''); const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const result: { name: string; phone: string }[] = [];
  for (const card of cards) { const name = card.match(/^FN(?:;[^:]*)?:(.+)$/mi)?.[1]?.trim(); const phone = card.match(/^TEL(?:;[^:]*)?:(.+)$/mi)?.[1]?.trim() || ''; if (name) result.push({ name: name.replace(/\\n/g, ' ').replace(/\\,/g, ',').slice(0, 100), phone: phone.slice(0, 100) }); }
  if (!result.length) throw new Error('未找到 UTF-8 格式的联系人，请从通讯录导出 .vcf 文件');
  if (result.length > 10000) throw new Error('单次最多导入 10000 位联系人'); return result;
}
