import { useRef, useState } from 'react';
import { useApp } from './context';
import { useStore, updateStore } from './store';
import { money, parseMoney, today, uid, type Direction } from './domain';
import { appendBatchEntries, type BatchRow } from './batchEntry';
import type { EntryFormProps } from './EntryForm';
import { Field, Icon } from './ui';

export function BatchEntryForm({ bookId, initialType = 'income' }: EntryFormProps) {
  const s = useStore();
  const { canEdit, close, notify } = useApp();
  const initialBook = s.books.find(b => b.id === bookId);
  const [type, setType] = useState<Direction>(initialBook?.type || initialType);
  const [book, setBook] = useState(initialBook?.id || '');
  const [date, setDate] = useState(today());
  const [occasion, setOccasion] = useState(initialBook?.occasion || s.occasions[0]);
  const [method, setMethod] = useState('微信');
  const [defaultAmount, setDefaultAmount] = useState('');
  const newRow = (): BatchRow => ({ id: uid(), name: '', relation: s.relations.includes('其他') ? '其他' : s.relations[0], amount: defaultAmount });
  const [rows, setRows] = useState<BatchRow[]>(() => [newRow()]);
  const [error, setError] = useState('');
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const submitting = useRef(false);
  const cents = rows.reduce((sum, row) => { try { return sum + parseMoney(row.amount); } catch { return sum; } }, 0);
  function change(id: string, patch: Partial<BatchRow>) { setRows(old => old.map(row => row.id === id ? { ...row, ...patch } : row)); setAllowDuplicates(false); }
  function save() {
    if (!canEdit || submitting.current) return;
    submitting.current = true;
    try {
      updateStore(old => appendBatchEntries(old, { type, bookId: book, date, occasion, method, allowDuplicates }, rows));
      close(); notify(`已保存 ${rows.length} 份心意，合计 ${s.privacy ? '****' : '¥ ' + money(cents, true)}`);
    } catch (e) { setError((e as Error).message); }
    finally { submitting.current = false; }
  }
  return <form className="batch-entry-form" onSubmit={e => { e.preventDefault(); save(); }}>
    <p className="data-hint">同一礼簿、日期和事由，一次核对多人礼金。全部校验通过后一起保存。</p>
    <div className="form-grid">
      <Field label="类型"><select aria-label="批量类型" value={type} onChange={e => { setType(e.target.value as Direction); setBook(''); setAllowDuplicates(false); }}><option value="income">收礼</option><option value="expense">送礼</option></select></Field>
      <Field label="归属礼簿"><select aria-label="批量归属礼簿" value={book} onChange={e => { setBook(e.target.value); const b = s.books.find(b => b.id === e.target.value); if (b) setOccasion(b.occasion); setAllowDuplicates(false); }}><option value="">日常{type === 'income' ? '收礼' : '送礼'}（自动归入）</option>{s.books.filter(b => b.type === type && !b.archived).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
      <Field label="来往日期"><input aria-label="批量来往日期" type="date" value={date} onChange={e => { setDate(e.target.value); setAllowDuplicates(false); }} required /></Field>
      <Field label="事由"><select aria-label="批量事由" value={occasion} onChange={e => { setOccasion(e.target.value); setAllowDuplicates(false); }}>{[...new Set([occasion, ...s.occasions])].map(value => <option key={value}>{value}</option>)}</select></Field>
      <Field label="新增行默认金额（元）"><input aria-label="新增行默认金额" inputMode="decimal" value={defaultAmount} onChange={e => setDefaultAmount(e.target.value)} placeholder="选填，只影响新行" maxLength={11} /></Field>
      <Field label="收付方式"><select aria-label="批量收付方式" value={method} onChange={e => setMethod(e.target.value)}>{['微信', '支付宝', '现金', '银行卡', '其他'].map(value => <option key={value}>{value}</option>)}</select></Field>
    </div>
    <datalist id="batch-contact-names">{s.contacts.map(c => <option key={c.id} value={c.name}>{c.relation}</option>)}</datalist>
    <div className="batch-rows">{rows.map((row, i) => <div className="batch-row" key={row.id}>
      <span className="batch-row-number">{i + 1}</span>
      <label>姓名<input aria-label={`批量第${i + 1}行姓名`} value={row.name} maxLength={100} required list="batch-contact-names" autoComplete="off" onChange={e => { const matches = s.contacts.filter(c => c.name === e.target.value.trim()); change(row.id, { name: e.target.value, ...(matches.length === 1 ? { relation: matches[0].relation } : {}) }); }} /></label>
      <label>关系<select aria-label={`批量第${i + 1}行关系`} value={row.relation} onChange={e => change(row.id, { relation: e.target.value })}>{[...new Set([row.relation, ...s.relations])].map(value => <option key={value}>{value}</option>)}</select></label>
      <label>金额（元）<input aria-label={`批量第${i + 1}行金额`} value={row.amount} required inputMode="decimal" maxLength={11} placeholder="0.00" onChange={e => change(row.id, { amount: e.target.value })} /></label>
      <button className="icon-btn danger-hover" type="button" aria-label={`删除批量第${i + 1}行`} disabled={rows.length === 1} onClick={() => setRows(old => old.filter(r => r.id !== row.id))}><Icon name="X" size={17} /></button>
    </div>)}</div>
    <button className="add-scan-row" type="button" disabled={rows.length >= 200 || !canEdit} onClick={() => setRows(old => [...old, newRow()])}><Icon name="Plus" size={17} />再添一位亲友</button>
    <label className="entry-duplicate"><input type="checkbox" checked={allowDuplicates} onChange={e => setAllowDuplicates(e.target.checked)} /><span>已核对，允许与账本中同日期、事由、金额的记录重复</span></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions"><span className="batch-total">{rows.length} 份心意 · 合计 <strong>¥ {s.privacy ? '****' : money(cents, true)}</strong></span><button className="btn btn-primary" disabled={!canEdit}><Icon name="Check" size={17} />保存本批记录</button></div>
  </form>;
}
