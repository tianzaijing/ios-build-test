import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useApp } from './context';
import { getStore, updateStore, useStore } from './store';
import { addDays, money, parseMoney, today, total, uid, validDate, type Contact, type Direction, type Entry } from './domain';
import { Avatar, Field, Icon } from './ui';
import { BatchEntryForm } from './BatchEntryForm';

export interface EntryFormProps {
  entry?: Entry;
  bookId?: string;
  initialType?: Direction;
  contactId?: string;
}

export function EntryForm(props: EntryFormProps) {
  const [mode, setMode] = useState('single');
  return <>{!props.entry && <div className="entry-mode tabs" role="group" aria-label="录入方式"><button type="button" aria-pressed={mode === 'single'} className={mode === 'single' ? 'active' : ''} onClick={() => setMode('single')}>单笔录入</button><button type="button" aria-pressed={mode === 'batch'} className={mode === 'batch' ? 'active' : ''} onClick={() => setMode('batch')}>批量录入</button></div>}<div hidden={mode !== 'single'}><SingleEntryForm {...props} /></div>{!props.entry && <div hidden={mode !== 'batch'}><BatchEntryForm {...props} /></div>}</>;
}

function SingleEntryForm({ entry, bookId, initialType = 'income', contactId }: EntryFormProps) {
  const s = useStore();
  const { close, notify, canEdit } = useApp();
  const initialContact = s.contacts.find(c => c.id === (entry?.contactId || contactId));
  const initialBook = s.books.find(b => b.id === (entry?.bookId || bookId));
  const [type, setType] = useState<Direction>(entry?.type || initialBook?.type || initialType);
  const [book, setBook] = useState(entry?.bookId || initialBook?.id || '');
  const [name, setName] = useState(initialContact?.name || '');
  const [personId, setPersonId] = useState(initialContact?.id || '');
  const [relation, setRelation] = useState(initialContact?.relation || (s.relations.includes('其他') ? '其他' : s.relations[0]));
  const [amount, setAmount] = useState(entry ? String(entry.amount / 100) : '');
  const [date, setDate] = useState(entry?.date || today());
  const [occasion, setOccasion] = useState(entry?.occasion || initialBook?.occasion || (s.occasions.includes('其他') ? '其他' : s.occasions[0]));
  const [method, setMethod] = useState(entry?.method || '微信');
  const [note, setNote] = useState(entry?.note || '');
  const [expanded, setExpanded] = useState(!!entry);
  const [error, setError] = useState('');
  const [savedCount, setSavedCount] = useState(0);
  const [duplicateAcknowledged, setDuplicateAcknowledged] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  const recentContacts = useMemo(() => {
    const orderedIds = [...s.entries]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .map(e => e.contactId);
    return [...new Set([...orderedIds, ...s.contacts.map(c => c.id)])]
      .map(id => s.contacts.find(c => c.id === id))
      .filter((c): c is Contact => !!c)
      .slice(0, 6);
  }, [s.entries, s.contacts]);
  const person = s.contacts.find(c => c.id === personId && c.name === name.trim() && c.relation === relation);
  const history = person ? s.entries.filter(e => e.contactId === person.id && e.id !== entry?.id) : [];
  const lastIncome = [...history].filter(e => e.type === 'income').sort((a, b) => b.date.localeCompare(a.date))[0];
  const lastExpense = [...history].filter(e => e.type === 'expense').sort((a, b) => b.date.localeCompare(a.date))[0];
  const duplicate = s.entries.some(e => e.id !== entry?.id && person && e.contactId === person.id && e.type === type && e.date === date && e.amount === Math.round(Number(amount) * 100) && e.occasion === occasion);
  const selectedBook = s.books.find(b => b.id === book);

  function selectPerson(c: Contact) {
    setName(c.name); setPersonId(c.id); setRelation(c.relation); setDuplicateAcknowledged(false);
  }
  function changeDirection(next: Direction) {
    if (next === type) return;
    setType(next); setBook(''); setDuplicateAcknowledged(false);
  }
  function save(continueEntry: boolean) {
    if (!canEdit || submitting.current) return;
    setError('');
    try {
      const cents = parseMoney(amount);
      if (!name.trim()) throw new Error('请填写来往人的姓名');
      if (!validDate(date)) throw new Error('请选择有效日期');
      if (duplicate && !duplicateAcknowledged) { setError('这位亲友今天已有同事由、同金额的记录。请勾选下方确认，避免重复记账。'); return; }
      submitting.current = true;
      updateStore(old => {
        let contacts = old.contacts;
        let books = old.books;
        let targetPerson = contacts.find(c => c.id === personId && c.name === name.trim() && c.relation === relation)
          || contacts.find(c => c.name === name.trim() && c.relation === relation);
        if (!targetPerson) {
          targetPerson = { id: uid(), name: name.trim(), relation, phone: '', note: '', color: contacts.length % 6 };
          contacts = [...contacts, targetPerson];
        }
        let targetBook = books.find(b => b.id === book && b.type === type);
        if (targetBook?.archived && entry?.bookId !== targetBook.id) throw new Error('这本礼簿已归档，请选择其他礼簿');
        if (!targetBook) {
          const dailyName = type === 'income' ? '日常收礼' : '日常送礼';
          targetBook = books.find(b => b.name === dailyName && b.type === type && !b.archived);
          if (!targetBook) {
            targetBook = { id: uid(), name: dailyName, type, occasion: '其他', date, note: '', color: type === 'income' ? 0 : 4, archived: false };
            books = [...books, targetBook];
          }
        }
        const value: Entry = { id: entry?.id || uid(), contactId: targetPerson.id, bookId: targetBook.id, type, amount: cents, date, occasion, method, note: note.trim(), memberId: entry?.memberId || old.activeMember, createdAt: entry?.createdAt || new Date().toISOString() };
        return { ...old, contacts, books, entries: entry ? old.entries.map(e => e.id === entry.id ? value : e) : [...old.entries, value] };
      });
      if (continueEntry && !entry) {
        setSavedCount(n => n + 1); setName(''); setPersonId(''); setAmount(''); setNote('');
        setRelation(getStore().relations.includes('其他') ? '其他' : getStore().relations[0]);
        setDuplicateAcknowledged(false); amountRef.current?.focus();
        notify('已保存，继续记下一份心意');
      } else { close(); notify(entry ? '这份心意已更新' : '记好啦，又一份心意被珍藏'); }
    } catch (err) { setError((err as Error).message); }
    finally { submitting.current = false; }
  }
  function submit(e: FormEvent) { e.preventDefault(); save(false); }

  return <form onSubmit={submit} className="entry-form entry-form-fast">
    <div className="direction-switch" role="group" aria-label="来往类型">
      <button type="button" aria-pressed={type === 'income'} className={type === 'income' ? 'active' : ''} onClick={() => changeDirection('income')}><Icon name="ArrowDownLeft" />收礼</button>
      <button type="button" aria-pressed={type === 'expense'} className={type === 'expense' ? 'active expense' : ''} onClick={() => changeDirection('expense')}><Icon name="ArrowUpRight" />送礼</button>
    </div>
    {!!savedCount && <div className="entry-saved" role="status"><Icon name="CheckCheck" size={17} />已连续记好 {savedCount} 笔，礼簿和日期已为你保留</div>}
    <div className={`amount-input ${type}`}>
      <label htmlFor="gift-amount">{type === 'income' ? '收到' : '送出'}礼金（元）</label>
      <div><span>¥</span><input ref={amountRef} id="gift-amount" aria-label="礼金（元）" value={amount} onChange={e => { setAmount(e.target.value); setDuplicateAcknowledged(false); }} inputMode="decimal" placeholder="0.00" required autoComplete="off" maxLength={11} /></div>
      <div className="quick-amounts" aria-label="常用礼金金额">{[200, 500, 600, 800, 1000].map(n => <button type="button" key={n} aria-pressed={amount === String(n)} className={amount === String(n) ? 'selected' : ''} onClick={() => { setAmount(String(n)); setDuplicateAcknowledged(false); }}>{n.toLocaleString('zh-CN')}</button>)}</div>
    </div>
    <Field label="来往人 *" full><input aria-label="来往人 *" value={name} onChange={e => {
      const value = e.target.value; setName(value); setDuplicateAcknowledged(false);
      const matches = s.contacts.filter(c => c.name === value.trim());
      if (matches.length === 1) selectPerson(matches[0]); else {
        if (personId) setRelation(s.relations.includes('其他') ? '其他' : s.relations[0]);
        setPersonId('');
      }
    }} placeholder="选择或输入姓名" required maxLength={100} list="contact-names" autoComplete="off" />
      <datalist id="contact-names">{s.contacts.map(c => <option key={c.id} value={c.name}>{c.relation}</option>)}</datalist>
    </Field>
    {!!recentContacts.length && <div className="recent-people"><div className="entry-label">最近来往 <span>轻点选择亲友</span></div><div className="recent-people-list">{recentContacts.map(c => <button key={c.id} type="button" className={person?.id === c.id ? 'selected' : ''} aria-pressed={person?.id === c.id} aria-label={`选择亲友${c.name}，${c.relation}`} onClick={() => selectPerson(c)}><Avatar name={c.name} color={c.color} /><span>{c.name}<small>{c.relation}</small></span></button>)}</div></div>}
    {!!history.length && <div className="entry-history"><div><Icon name="Clock3" size={15} /><strong>和{name}的来往</strong><span>{history.length} 笔</span></div><p>累计收礼 <strong className="income">{s.privacy ? '****' : `¥ ${money(total(history, 'income'))}`}</strong><i />累计送礼 <strong className="expense">{s.privacy ? '****' : `¥ ${money(total(history, 'expense'))}`}</strong></p>{(type === 'expense' ? lastIncome : lastExpense) && <small>上次{type === 'expense' ? '收到' : '送出'}的心意：{s.privacy ? '****' : `¥ ${money((type === 'expense' ? lastIncome : lastExpense)!.amount)}`} · {(type === 'expense' ? lastIncome : lastExpense)!.occasion}，金额仅供回顾</small>}</div>}
    <div className="entry-occasion"><span className="entry-label">人情事由</span><div>{[...new Set([occasion, ...s.occasions])].map(value => <button type="button" key={value} className={occasion === value ? 'selected' : ''} aria-pressed={occasion === value} onClick={() => { setOccasion(value); setDuplicateAcknowledged(false); }}>{value}</button>)}</div></div>
    <div className="entry-date-row"><Icon name="CalendarDays" size={16} /><span>{date === today() ? '今天' : date === addDays(today(), -1) ? '昨天' : date.replaceAll('-', '.')}</span><div>{[{ label: '今天', value: today() }, { label: '昨天', value: addDays(today(), -1) }].map(item => <button type="button" key={item.label} className={date === item.value ? 'selected' : ''} aria-pressed={date === item.value} onClick={() => { setDate(item.value); setDuplicateAcknowledged(false); }}>{item.label}</button>)}<button type="button" onClick={() => setExpanded(true)}>其他日期</button></div></div>
    <button className={`entry-expand ${expanded ? 'expanded' : ''}`} type="button" aria-expanded={expanded} aria-controls="entry-more-fields" onClick={() => setExpanded(!expanded)}><span><Icon name="Settings2" size={16} />更多信息 <small>{selectedBook?.name || `日常${type === 'income' ? '收礼' : '送礼'}`} · {relation} · {method}</small></span><Icon name="ChevronDown" size={17} /></button>
    <div id="entry-more-fields" hidden={!expanded}><div className="form-grid entry-more-grid">
      <Field label="关系"><select aria-label="关系" value={relation} onChange={e => { setRelation(e.target.value); setDuplicateAcknowledged(false); }}>{[...new Set([relation, ...s.relations])].map(x => <option key={x}>{x}</option>)}</select></Field>
      <Field label="归属礼簿"><select aria-label="归属礼簿" value={book} onChange={e => { setBook(e.target.value); const b = s.books.find(b => b.id === e.target.value); if (b && b.occasion !== '其他') setOccasion(b.occasion); setDuplicateAcknowledged(false); }}><option value="">日常{type === 'income' ? '收礼' : '送礼'}（自动归入）</option>{s.books.filter(b => b.type === type && (!b.archived || entry?.bookId === b.id)).map(b => <option key={b.id} value={b.id}>{b.name}{b.archived ? '（已归档）' : ''}</option>)}</select></Field>
      <Field label="来往日期 *"><input type="date" aria-label="来往日期 *" value={date} onChange={e => { setDate(e.target.value); setDuplicateAcknowledged(false); }} required /></Field>
      <Field label="收付方式"><select aria-label="收付方式" value={method} onChange={e => setMethod(e.target.value)}>{['微信', '支付宝', '现金', '银行卡', '其他'].map(x => <option key={x}>{x}</option>)}</select></Field>
      <Field label="备注" full><textarea aria-label="备注" placeholder="写下这份心意的小细节（选填）" value={note} onChange={e => setNote(e.target.value)} maxLength={2000} rows={2} /></Field>
    </div></div>
    {duplicate && <label className="entry-duplicate"><input type="checkbox" checked={duplicateAcknowledged} onChange={e => setDuplicateAcknowledged(e.target.checked)} /><span>今天已有同事由、同金额的来往，我确认再记一笔</span></label>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions entry-form-actions"><span className="form-footnote"><Icon name="ShieldCheck" size={14} />保存在本机</span>{!entry && <button type="button" className="btn" disabled={!canEdit} onClick={e => { if (e.currentTarget.form?.reportValidity()) save(true); }}>保存并继续</button>}<button className="btn btn-primary" disabled={!canEdit}><Icon name="Check" size={17} />{entry ? '保存修改' : '记下这份心意'}</button></div>
  </form>;
}
