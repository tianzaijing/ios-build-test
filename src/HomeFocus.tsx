import { useApp } from './context';
import { daysUntil, money, today, total } from './domain';
import { EntryForm } from './forms';
import { periodRange } from './period';
import { useStore, updateStore } from './store';
import { Icon, occasionIcon } from './ui';

export function HomeFocus() {
  const s = useStore();
  const { navigate, open, notify, canEdit } = useApp();
  const range = periodRange('month');
  const entries = s.entries.filter(e => e.date >= range.from && e.date <= range.to);
  const income = total(entries, 'income'), expense = total(entries, 'expense');
  const upcoming = s.reminders.filter(r => !r.done && daysUntil(r.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  const month = Number(today().slice(5, 7));
  return <div className="home-focus">
    <section className="month-card" aria-label="本月人情概况">
      <div className="month-card-heading"><span><i />{month} 月人情小结</span><button aria-label={s.privacy ? '显示礼金金额' : '隐藏礼金金额'} className="icon-btn" onClick={() => { try { updateStore(old => ({ ...old, privacy: !old.privacy })); } catch (e) { notify((e as Error).message, true); } }}><Icon name={s.privacy ? 'EyeOff' : 'Eye'} size={18} /></button></div>
      <div className="month-amounts"><div><span>本月收礼 <Icon name="ArrowDownLeft" size={14} /></span><strong>{s.privacy ? '****' : <><small>¥</small>{money(income, true)}</>}</strong></div><div><span>本月送礼 <Icon name="ArrowUpRight" size={14} /></span><strong>{s.privacy ? '****' : <><small>¥</small>{money(expense, true)}</>}</strong></div></div>
      <div className="month-footer"><span>收送结余 <strong>{s.privacy ? '****' : `¥ ${money(income - expense)}`}</strong><i />共 {entries.length} 笔</span><button onClick={() => navigate('records', 'month')}>查看本月明细<Icon name="ArrowRight" size={14} /></button></div>
    </section>
    <div className="focus-side"><div className="focus-quick-actions"><button disabled={!canEdit} onClick={() => open({ title: '记一笔收礼', content: <EntryForm /> })}><span className="quick-icon income"><Icon name="ArrowDownLeft" size={22} /></span><span><strong>收礼</strong><small>收下一份心意</small></span><Icon name="Plus" size={17} /></button><button disabled={!canEdit} onClick={() => open({ title: '记一笔送礼', content: <EntryForm initialType="expense" /> })}><span className="quick-icon expense"><Icon name="ArrowUpRight" size={22} /></span><span><strong>送礼</strong><small>送出一份祝福</small></span><Icon name="Plus" size={17} /></button></div>
      <button className="next-event" onClick={() => navigate('reminders', upcoming?.id || '')}><span className="next-event-icon"><Icon name={upcoming ? occasionIcon(upcoming.occasion) : 'CalendarDays'} size={23} /></span><span><small>下一份惦记</small><strong>{upcoming?.name || '记下一个重要日子'}</strong></span><span className="next-event-count">{upcoming ? <><strong>{daysUntil(upcoming.date) || '今'}</strong><small>{daysUntil(upcoming.date) ? '天后' : '天'}</small></> : <Icon name="ArrowRight" size={19} />}</span></button>
    </div>
  </div>;
}
