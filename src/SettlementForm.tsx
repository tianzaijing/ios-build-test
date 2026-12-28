import { useState, type FormEvent } from 'react';
import { useApp } from './context';
import { money, parseMoney, today, total, uid, type Settlement } from './domain';
import { useStore, updateStore } from './store';
import { Field, Icon } from './ui';

export function SettlementForm({ contactId, settlement }: { contactId: string; settlement?: Settlement }) {
  const state = useStore();
  const { close, notify, canEdit } = useApp();
  const entries = state.entries.filter(e => e.contactId === contactId);
  const gross = total(entries, 'income') - total(entries, 'expense');
  const settled = state.settlements.filter(r => r.contactId === contactId && r.id !== settlement?.id).reduce((sum, r) => sum + r.amount, 0);
  const remaining = gross - settled;
  const [amount, setAmount] = useState(settlement ? String(settlement.amount / 100) : '');
  const [date, setDate] = useState(settlement?.date || today());
  const [note, setNote] = useState(settlement?.note || '');
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canEdit) return;
    try {
      const cents = parseMoney(amount);
      if (remaining <= 0) throw new Error('当前没有可登记归还的差额');
      if (cents > remaining) throw new Error('归还金额不能大于当前剩余差额');
      updateStore(old => {
        const others = settlement ? old.settlements.filter(r => r.id !== settlement.id) : old.settlements;
        const item: Settlement = { id: settlement?.id || uid(), contactId, amount: cents, date, note: note.trim(), createdAt: settlement?.createdAt || new Date().toISOString() };
        return { ...old, settlements: [...others, item] };
      });
      close();
      notify(settlement ? '归还登记已修改，原始礼金记录不变' : '已登记归还冲抵，原始礼金记录不变');
    } catch (cause) { setError((cause as Error).message); }
  }
  return <form className="settlement-form" onSubmit={submit}>
    <div className="settlement-summary"><div><span>原始应收差额</span><strong className="income">¥ {money(gross, true)}</strong></div><div><span>此前已归还</span><strong className="settled-value">¥ {money(settled, true)}</strong></div><div><span>当前待归还</span><strong className="owe-contact">¥ {money(remaining, true)}</strong></div></div>
    <div className="settlement-explainer"><Icon name="ShieldCheck" size={17}/><span>这笔金额单独保存，只冲抵待还差额；原始收礼、送礼明细保持完整。</span></div>
    <Field label="归还金额（元） *"><input aria-label="归还金额" autoFocus inputMode="decimal" placeholder="输入实际归还金额" value={amount} onChange={e => setAmount(e.target.value)} maxLength={11} required/></Field>
    <div className="settlement-shortcuts">{[100, 500, 1000].filter(n => n * 100 <= remaining).map(n => <button type="button" key={n} onClick={() => setAmount(String(n))}>¥ {n}</button>)}{remaining > 0 && <button type="button" onClick={() => setAmount((remaining / 100).toFixed(2))}>全部 ¥ {money(remaining, true)}</button>}</div>
    <div className="form-grid"><Field label="归还日期 *"><input aria-label="归还日期" type="date" value={date} onChange={e => setDate(e.target.value)} required/></Field><Field label="备注（选填）"><input aria-label="归还备注" placeholder="例如：2025年已经回礼" value={note} onChange={e => setNote(e.target.value)} maxLength={200}/></Field></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions"><span className="form-footnote">最多可登记 ¥{money(remaining, true)}</span><button className="btn" type="button" onClick={close}>取消</button><button className="btn btn-primary" disabled={!canEdit || remaining <= 0}><Icon name="Check" size={16}/>{settlement ? '保存修改' : '确认已归还'}</button></div>
  </form>;
}
