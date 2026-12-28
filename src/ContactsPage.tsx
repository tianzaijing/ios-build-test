import { useEffect, useMemo, useRef, useState } from 'react';
import { ContactForm, EntryForm } from './forms';
import { useApp } from './context';
import { useStore, updateStore, refreshStore } from './store';
import { contactBalance, contactInitial, contactSearchKey } from './contactIndex';
import { money, type Contact } from './domain';
import { ConfirmContent, Icon, PageHeading, Pill, Avatar, Empty, SectionHeading } from './ui';
import { EntryTable } from './pages';
import { SettlementForm } from './SettlementForm';

function ContactLedgerRow({ contact, selected, selecting, swiped, hiddenAmount, onChoose, onOpen, onDelete, onSwipeChange }: {
  contact: Contact; selected: boolean; selecting: boolean; swiped: boolean; hiddenAmount: boolean;
  onChoose: () => void; onOpen: () => void; onDelete: () => void; onSwipeChange: (open: boolean) => void;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const [shift, setShift] = useState(0);
  const store = useStore();
  const balance = contactBalance(store.entries, contact.id, store.settlements);
  useEffect(() => setShift(swiped ? -86 : 0), [swiped]);
  function pointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY };
    dragged.current = false;
  }
  function pointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    const dx = e.clientX - start.current.x, dy = e.clientY - start.current.y;
    start.current = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      dragged.current = true;
      const next = dx < 0;
      setShift(next ? -86 : 0);
      if (next && !swiped) { onSwipeChange(true); setShift(-86); }
      else if (!next && swiped) { onSwipeChange(false); onCloseSwipe(); }
    }
  }
  function onCloseSwipe() { setShift(0); }
  return <div className={`contact-ledger-swipe ${swiped ? 'swiped' : ''}`} onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={() => { start.current = null; }}>
    <button className="contact-swipe-delete" type="button" aria-label={`删除联系人${contact.name}`} onClick={onDelete}><Icon name="Trash2" size={19}/>删除</button>
    <button
      className={`contact-ledger-row ${selected ? 'selected' : ''}`}
      style={{ transform: `translateX(${shift}px)` }}
      type="button"
      onClick={e => { if (dragged.current) { e.preventDefault(); dragged.current = false; return; } if (selecting) onChoose(); else if (swiped) { onSwipeChange(false); onCloseSwipe(); } else onOpen(); }}
      aria-label={`${contact.name}${contact.note ? `（${contact.note}）` : ''}，收礼${money(balance.received)}元，送礼${money(balance.gifted)}元，${balance.relation === 'owes-them' ? `差他${money(balance.balance)}元` : balance.relation === 'owes-me' ? `差我${money(-balance.balance)}元` : '持平'}`}
    >
      {selecting && <span className={`contact-select-check ${selected ? 'checked' : ''}`} aria-hidden="true">{selected && <Icon name="Check" size={13}/>}</span>}
      <Avatar name={contact.name} color={contact.color}/>
      <span className="contact-ledger-person"><strong>{contact.name}{contact.note.trim() && <small className="contact-inline-note">（{contact.note.trim()}）</small>}</strong><small>收礼 {hiddenAmount ? '****' : money(balance.received)} 元 <i/> 送礼 {hiddenAmount ? '****' : money(balance.gifted)} 元</small></span>
      <span className={`contact-balance ${balance.relation}`}>
        <strong>{balance.relation === 'even' ? '持平' : <>{balance.relation === 'owes-them' ? '差他 ' : '差我 '}<b>{hiddenAmount ? '****' : `¥ ${money(Math.abs(balance.balance))}`}</b></>}</strong>
        <small>{contact.relation}</small>
      </span>
      <span className="contact-ledger-arrow" aria-hidden="true"><Icon name="ChevronRight" size={19}/></span>
    </button>
  </div>;
}

export function ContactsPage() {
  const s = useStore();
  const { param, navigate, open, close, notify, canEdit } = useApp();
  const [query, setQuery] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [swiped, setSwiped] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  function requestDelete(ids: string[]) {
    const targets = new Set(ids);
    const contacts = s.contacts.filter(c => targets.has(c.id));
    if (!contacts.length) return;
    const attached = s.entries.filter(e => targets.has(e.contactId)).length;
    const settled = s.settlements.filter(e => targets.has(e.contactId)).length;
    const description = contacts.length === 1
      ? `将删除「${contacts[0].name}」、${attached} 笔原始礼金记录及 ${settled} 条归还冲抵登记。删除后无法直接撤销。`
      : `将删除 ${contacts.length} 位联系人、${attached} 笔原始礼金记录及 ${settled} 条归还冲抵登记。删除后无法直接撤销。`;
    open({ title: contacts.length === 1 ? '删除这位联系人？' : `删除 ${contacts.length} 位联系人？`, description, content: <ConfirmContent text="请确认这是有意整理的人情台账。关联礼金也会一并移除。" label={contacts.length === 1 ? '删除联系人和礼金记录' : `删除 ${contacts.length} 位联系人和礼金记录`} onClose={close} action={() => {
      try {
        updateStore(old => ({ ...old, contacts: old.contacts.filter(c => !targets.has(c.id)), entries: old.entries.filter(e => !targets.has(e.contactId)), settlements: old.settlements.filter(e => !targets.has(e.contactId)) }));
        setSelected([]); setSelecting(false); setSwiped(''); close();
        if (param && targets.has(param)) navigate('contacts');
        notify(`已删除 ${contacts.length} 位联系人及 ${attached} 笔关联记录`);
      } catch (error) { notify((error as Error).message, true); }
    }}/> });
  }

  const person = s.contacts.find(c => c.id === param);
  const sorted = useMemo(() => s.contacts
    .filter(c => contactSearchKey(c).includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => {
      const aa = contactInitial(a.name), bb = contactInitial(b.name);
      return aa.localeCompare(bb) || a.name.localeCompare(b.name, 'zh-CN');
    }), [s.contacts, query]);
  const grouped = useMemo(() => {
    const map = new Map<string, Contact[]>();
    for (const contact of sorted) {
      const initial = contactInitial(contact.name);
      map.set(initial, [...(map.get(initial) ?? []), contact]);
    }
    return [...map.entries()];
  }, [sorted]);

  function refresh() {
    setRefreshing(true);
    const ok = refreshStore();
    setTimeout(() => setRefreshing(false), 220);
    notify(ok ? '联系人列表已刷新' : '未能读取最新本机账本，请检查存储空间', !ok);
  }
  function headerDelete() {
    if (!selecting) { setSelected([]); setSelecting(true); return; }
    if (!selected.length) { setSelecting(false); return; }
    requestDelete(selected);
  }

  if (person) {
    const entries = s.entries.filter(e => e.contactId === person.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    const balance = contactBalance(s.entries, person.id, s.settlements);
    const settledRows = s.settlements.filter(r => r.contactId === person.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    return <><PageHeading eyebrow="常来往，常对账" title="联系人" text="原始往来与已归还金额分开记录，方便回礼后对账。" action={<div className="contact-heading-actions"><button className="icon-btn" aria-label="刷新联系人列表" onClick={refresh}><Icon name="RefreshCw" size={18}/></button><button className="btn" onClick={() => navigate('contacts')}><Icon name="ArrowLeft" size={16}/>返回联系人</button>{canEdit && <><button className="btn" disabled={balance.remaining <= 0} onClick={() => open({ title: '登记已归还', content: <SettlementForm contactId={person.id}/> })}><Icon name="Wallet" size={16}/>登记已归还</button><button className="btn btn-primary" onClick={() => open({ title: '记一笔人情', content: <EntryForm contactId={person.id}/> })}><Icon name="Plus" size={17}/>记一笔</button></>}</div>}/>
      <section className="contact-account-hero panel"><Avatar name={person.name} color={person.color} size="avatar-xl"/><div className="contact-account-copy"><h2>{person.name} {person.note.trim() && <small>（{person.note.trim()}）</small>}<Pill>{person.relation}</Pill></h2><p>{person.phone || '还未填写联系方式'}</p></div><div className={`contact-account-balance ${balance.relation}`}><span>人情往来</span><strong>{balance.relation === 'even' ? '持平' : <>{balance.relation === 'owes-them' ? '差他' : '差我'} ¥ {s.privacy ? '****' : money(Math.abs(balance.balance))}</>}</strong><small>{entries.length} 笔来往</small></div>{canEdit && <div className="contact-account-actions"><button className="btn" onClick={() => open({ title: '编辑联系人', content: <ContactForm contact={person}/> })}><Icon name="Pencil" size={16}/>编辑资料</button><button className="icon-btn danger-hover" aria-label={`删除联系人${person.name}`} onClick={() => requestDelete([person.id])}><Icon name="Trash2"/></button></div>}</section>
      <div className="summary-strip"><div><span>收礼金额</span><strong className="income">{s.privacy ? '****' : `¥ ${money(balance.received, true)}`}</strong></div><div><span>送礼金额</span><strong className="expense">{s.privacy ? '****' : `¥ ${money(balance.gifted, true)}`}</strong></div><div><span>收送差额</span><strong className={balance.relation}>{s.privacy ? '****' : `¥ ${money(Math.abs(balance.balance), true)}`}</strong></div><div><span>共同心意</span><strong>{entries.length}<small> 笔</small></strong></div></div>
      <section className="panel contact-ledger-summary"><SectionHeading title="原始往来汇总" text="仅统计真实收礼和送礼记录，不包含冲抵"/><div className="contact-summary-chips"><div><span>原始收礼</span><strong className="income">¥ {s.privacy?'****':money(balance.received,true)}</strong></div><div><span>原始送礼</span><strong className="expense">¥ {s.privacy?'****':money(balance.gifted,true)}</strong></div><div><span>已归还冲抵</span><strong className="settled-value">¥ {s.privacy?'****':money(balance.repaid,true)}</strong></div><div><span>剩余差额</span><strong className={balance.relation==='owes-them'?'owe-contact':balance.relation==='owes-me'?'owes-me':'even-contact'}>{s.privacy?'****':balance.relation==='owes-me'?'差我 ¥ '+money(-balance.balance):balance.balance>0?'差他 ¥ '+money(balance.remaining):'持平'}</strong></div></div></section>
      <section className="panel settlement-history-panel"><SectionHeading title="已归还登记" text={`${settledRows.length} 条冲抵记录`} action={canEdit&&balance.remaining>0&&<button className="text-btn" onClick={()=>open({title:'登记已归还',content:<SettlementForm contactId={person.id}/>})}>继续登记 <Icon name="ArrowRight" size={14}/></button>}/>{settledRows.length?<div className="settlement-list">{settledRows.map((item,index)=><div className="settlement-row" key={item.id}><span className="settlement-number">{String(settledRows.length-index).padStart(2,'0')}</span><span className="settlement-date">{item.date.replaceAll('-','.')}</span><span className="settlement-note">{item.note||'已登记归还'}</span><strong>{s.privacy?'****':'− ¥ '+money(item.amount)}</strong>{canEdit&&<span className="settlement-actions"><button className="icon-btn" aria-label={`修改归还登记${item.date}`} onClick={()=>open({title:'修改归还登记',content:<SettlementForm contactId={person.id} settlement={item}/>})}><Icon name="Pencil" size={15}/></button><button className="icon-btn danger-hover" aria-label={`删除归还登记${item.date}`} onClick={()=>open({title:'删除归还登记？',content:<ConfirmContent text={`将撤销 ${item.date} 归还 ¥${money(item.amount)} 的冲抵，仅恢复差额展示，不改动原始礼金。`} onClose={close} action={()=>{try{updateStore(old=>({...old,settlements:old.settlements.filter(r=>r.id!==item.id)}));close();notify('归还冲抵已删除，原始礼金记录不变');}catch(error){notify((error as Error).message,true);}}}/>})}><Icon name="Trash2" size={15}/></button></span>}</div>)}</div>:<div className="settlement-empty"><Icon name="Wallet" size={22}/><span>尚无归还冲抵。下面的明细始终保留原始收送礼。</span></div>}</section>
      <section className="panel"><SectionHeading title="原始来往明细" text="只显示真实收礼与送礼记录"/><EntryTable entries={entries}/></section></>;
  }

  const letters = grouped.map(([letter]) => letter);
  return <div className="contacts-page"><div className="contacts-titlebar"><div><span className="eyebrow">礼尚往来，有迹可循</span><h1>联系人</h1></div><div className="contacts-title-actions"><button className={`icon-btn ${selecting ? 'contact-select-active' : ''}`} aria-label={selecting && selected.length ? `删除已选 ${selected.length} 位联系人` : selecting ? '退出联系人多选' : '选择联系人删除'} title={selecting && selected.length ? `删除已选 ${selected.length} 位` : '选择删除'} disabled={!canEdit} onClick={headerDelete}><Icon name={selecting && !selected.length ? 'X' : 'Trash2'} size={19}/>{selecting && !!selected.length && <span>{selected.length}</span>}</button><button className={`icon-btn ${refreshing ? 'spin' : ''}`} aria-label="刷新联系人列表" title="刷新本机联系人" onClick={refresh}><Icon name="RefreshCw" size={19}/></button><button className="btn btn-primary contacts-add" disabled={!canEdit} onClick={() => open({ title: '添加联系人', description: '记下一个常来往的人，留住一份长久的情谊。', content: <ContactForm/> })}><Icon name="Plus" size={18}/><span>新增</span></button></div></div>
    <label className="contacts-search"><Icon name="Search" size={18}/><input type="search" aria-label="搜索联系人" placeholder="输入拼音首字母或关键字搜索" value={query} onChange={e => setQuery(e.target.value)}/>{!!query && <button type="button" className="icon-btn" aria-label="清除搜索" onClick={() => setQuery('')}><Icon name="X" size={16}/></button>}</label>
    {selecting && <div className="contacts-selection-bar"><span>已选择 {selected.length} 位联系人</span><button className="text-btn muted" onClick={() => { setSelecting(false); setSelected([]); }}>取消选择</button>{!!selected.length && <button className="text-btn danger" onClick={() => requestDelete(selected)}>删除选中</button>}</div>}
    {grouped.length ? <div className="contacts-content"><div className="contact-groups">{grouped.map(([letter, people]) => <section className="contact-letter-group" id={`contact-letter-${letter}`} key={letter}><h2>{letter}</h2><div>{people.map(c => <ContactLedgerRow key={c.id} contact={c} selected={selected.includes(c.id)} selecting={selecting} swiped={swiped === c.id} hiddenAmount={s.privacy} onChoose={() => setSelected(ids => ids.includes(c.id) ? ids.filter(id => id !== c.id) : [...ids, c.id])} onOpen={() => { setSwiped(''); navigate('contacts', c.id); }} onDelete={() => requestDelete([c.id])} onSwipeChange={isOpen => setSwiped(isOpen ? c.id : '')} />)}</div></section>)}</div><aside className="contact-alpha-index" aria-label="拼音首字母索引">{letters.map(letter => <button type="button" aria-label={`跳转到${letter}`} key={letter} onClick={() => document.getElementById(`contact-letter-${letter}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{letter}</button>)}</aside></div> : <Empty title="没有找到联系人" text="试试姓名、关系、电话号码或拼音首字母" action={<button className="btn" onClick={() => setQuery('')}>清除搜索</button>}/>}
    <div className="contacts-footer">共 <strong>{sorted.length}</strong> 位联系人</div><button className="contacts-scan-fab" aria-label="拍照识别人情礼簿" title="拍照识别礼簿" onClick={() => navigate('scan')}><Icon name="Camera" size={21}/><span>拍照识别</span></button>
  </div>;
}
