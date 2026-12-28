import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from './context';
import type { Entry } from './domain';
import { money, today } from './domain';
import { useStore } from './store';
import { Icon, PageHeading, SectionHeading } from './ui';

type Mode = 'year' | 'month' | 'relation';
const red = '#E63939';
const teal = '#34A8B8';
const label: Record<string, string> = {
  year: '按年', month: '按月', relation: '按关系', only: '仅看礼金',
  all: '全部年份', stats: '统计', export: '导出',
  title: '收送礼趋势', receive: '收礼', send: '送礼',
  yearCompare: '按年份对比', everyMonth: '每月往来', relationSummary: '亲友关系',
  hidden: '金额隐私已开启，关闭后可查看统计图',
  bar: '柱状', line: '折线', changeLine: '切换折线图', changeBar: '切换柱状图',
  table: '收送统计表', amountUnit: '金额单位：元',
  yearCol: '年份', monthCol: '月份', relationCol: '关系', diff: '收送差', detail: '明细',
  receivedHeart: '收到的心意', sentBlessing: '送出的祝福', allYears: '全部年份',
};

function makeGroups(entries: Entry[], mode: Mode, year: string, contacts: ReturnType<typeof useStore>['contacts']) {
  const scoped = mode === 'year' ? entries : entries.filter(e => year === 'all' || e.date.startsWith(year));
  const relations = new Map(contacts.map(c => [c.id, c.relation]));
  const map = new Map<string, Entry[]>();
  for (const entry of scoped) {
    const key = mode === 'year' ? entry.date.slice(0, 4) : mode === 'month' ? entry.date.slice(5, 7) : relations.get(entry.contactId) || '其他';
    map.set(key, [...(map.get(key) || []), entry]);
  }
  let keys = [...map.keys()];
  if (mode === 'month') keys = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  if (mode === 'year') keys.sort((a, b) => a.localeCompare(b));
  if (mode === 'relation') keys.sort((a, b) => a.localeCompare(b, 'zh-CN'));
  return keys.map(key => {
    const rows = map.get(key) || [];
    const income = rows.filter(e => e.type === 'income').reduce((n, e) => n + e.amount, 0) / 100;
    const expense = rows.filter(e => e.type === 'expense').reduce((n, e) => n + e.amount, 0) / 100;
    return { key, label: mode === 'month' ? Number(key) + '月' : key, income, expense };
  });
}

export function StatsPage() {
  const store = useStore();
  const { navigate, notify } = useApp();
  const [mode, setMode] = useState<Mode>('year');
  const [year, setYear] = useState(today().slice(0, 4));
  const [chart, setChart] = useState<'bar' | 'line'>('bar');
  const [onlyGifts, setOnlyGifts] = useState(false);
  const years = [...new Set([today().slice(0, 4), ...store.entries.map(e => e.date.slice(0, 4))])].sort().reverse();
  const period = year === 'all' ? label.allYears : year + ' 年';
  const scope = year === 'all' ? store.entries : store.entries.filter(e => e.date.startsWith(year));
  const received = scope.filter(e => e.type === 'income');
  const sent = onlyGifts ? [] : scope.filter(e => e.type === 'expense');
  const groups = useMemo(() => makeGroups(store.entries, mode, year, store.contacts).map(g => ({ ...g, expense: onlyGifts ? 0 : g.expense })), [store.entries, store.contacts, mode, year, onlyGifts]);

  async function exportData() {
    try {
      const { exportExcel } = await import('./dataio');
      await exportExcel(store, onlyGifts ? scope.filter(e => e.type === 'income') : scope, false, '人情统计-' + year);
      notify('当前统计范围已导出');
    } catch (error) { notify((error as Error).message, true); }
  }

  function openRow(group: typeof groups[number]) {
    if (mode === 'relation') {
      navigate('records', 'rel:' + encodeURIComponent(group.label) + (onlyGifts ? '|income' : ''));
      return;
    }
    const selectedYear = mode === 'year' ? group.key : year;
    const from = mode === 'year' ? selectedYear + '-01-01' : year === 'all' ? '' : year + '-' + group.key + '-01';
    const to = mode === 'year' ? selectedYear + '-12-31' : year === 'all' ? '' : new Date(Date.UTC(Number(year), Number(group.key), 0)).toISOString().slice(0, 10);
    navigate('records', from + '|' + to + '|' + (onlyGifts ? 'income' : ''));
  }

  return <div className="gift-stats-page">
    <PageHeading eyebrow="来往清楚，礼数周全" title={label.stats} text="收了多少、送了多少，每份往来都清清楚楚。" action={<><select className="btn stats-year-select" value={year} onChange={e => setYear(e.target.value)} aria-label={label.stats + '年份'}><option value="all">{label.all}</option>{years.map(y => <option key={y}>{y}</option>)}</select><button className="btn" onClick={exportData}><Icon name="Download" size={16}/>{label.export}</button></>} />
    <div className="gift-stats-tabs" role="tablist" aria-label="统计方式">{([['year', label.year], ['month', label.month], ['relation', label.relation]] as [Mode, string][]).map(([key, text]) => <button key={key} role="tab" aria-selected={mode === key} className={mode === key ? 'selected' : ''} onClick={() => setMode(key)}>{text}</button>)}<button className={'stats-only-gift ' + (onlyGifts ? 'selected' : '')} role="switch" aria-checked={onlyGifts} onClick={() => setOnlyGifts(x => !x)}><span>{onlyGifts ? '✓' : '○'}</span>{label.only}</button></div>
    <section className="gift-summary-pair" aria-label={period + '收送礼金统计'}>
      <div className="gift-summary-side receive-side"><div><Icon name="ArrowDownLeft" size={16}/><span>{label.receive}</span></div><strong>{store.privacy ? '****' : '¥ ' + money(received.reduce((n, e) => n + e.amount, 0), true)}</strong><small>{received.length} 笔 · {label.receivedHeart}</small></div>
      <div className="gift-summary-side send-side"><div><Icon name="ArrowUpRight" size={16}/><span>{label.send}</span></div><strong>{store.privacy ? '****' : '¥ ' + money(sent.reduce((n, e) => n + e.amount, 0), true)}</strong><small>{sent.length} 笔 · {label.sentBlessing}</small></div>
    </section>
    <section className="panel gift-trend-panel"><div className="section-heading"><div><h2>{label.table}</h2><span>{mode === 'year' ? label.yearCompare : mode === 'month' ? period + label.everyMonth : period + label.relationSummary}</span></div><div className="gift-trend-actions"><div className="gift-legend"><span><i className="gift-dot receive-dot"/>{label.receive}</span>{!onlyGifts && <span><i className="gift-dot send-dot"/>{label.send}</span>}</div><button className="icon-btn stats-trend-switch" aria-label={chart === 'bar' ? label.changeLine : label.changeBar} onClick={() => setChart(x => x === 'bar' ? 'line' : 'bar')}><Icon name="ChartNoAxesCombined" size={18}/><span>{chart === 'bar' ? label.line : label.bar}</span></button></div></div>
      {store.privacy ? <div className="gift-chart-private"><Icon name="EyeOff" size={25}/><span>{label.hidden}</span></div> : <div className="gift-trend-chart"><ResponsiveContainer width="100%" height={285}>{chart === 'bar' ? <BarChart data={groups} margin={{ top: 16, right: 10, left: 0, bottom: 0 }} barGap={4}><CartesianGrid stroke="#f0f1f2" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#555b62', fontSize: 12 }}/><YAxis axisLine={false} tickLine={false} tick={{ fill: '#777d84', fontSize: 11 }} tickFormatter={v => v >= 10000 ? v / 10000 + '万' : String(v)} width={43}/><Tooltip formatter={(v: number) => '¥ ' + money(Math.round(v * 100))}/><Bar dataKey="income" name={label.receive} fill={red} radius={[4, 4, 0, 0]} maxBarSize={30}/>{!onlyGifts && <Bar dataKey="expense" name={label.send} fill={teal} radius={[4, 4, 0, 0]} maxBarSize={30}/>}</BarChart> : <LineChart data={groups} margin={{ top: 16, right: 10, left: 0, bottom: 0 }}><CartesianGrid stroke="#f0f1f2" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#555b62', fontSize: 12 }}/><YAxis axisLine={false} tickLine={false} tick={{ fill: '#777d84', fontSize: 11 }} tickFormatter={v => v >= 10000 ? v / 10000 + '万' : String(v)} width={43}/><Tooltip formatter={(v: number) => '¥ ' + money(Math.round(v * 100))}/><Line type="monotone" dataKey="income" name={label.receive} stroke={red} strokeWidth={2.5} dot={{ r: 3, fill: red }}/>{!onlyGifts && <Line type="monotone" dataKey="expense" name={label.send} stroke={teal} strokeWidth={2.5} dot={{ r: 3, fill: teal }}/>}</LineChart>}</ResponsiveContainer></div>}
    </section>
    <section className="panel gift-stats-table-panel"><SectionHeading title={label.table} text={period + ' · ' + label.amountUnit}/><div className="table-wrap"><table className="simple-table gift-stats-table"><thead><tr><th>{mode === 'year' ? label.yearCol : mode === 'month' ? label.monthCol : label.relationCol}</th><th>{label.receive}</th><th>{label.send}</th><th>{label.diff}</th><th>{label.detail}</th></tr></thead><tbody>{groups.map(group => { const got = Math.round(group.income * 100); const sentAmount = Math.round(group.expense * 100); return <tr key={group.key || group.label} className="gift-stats-click-row" tabIndex={0} aria-label={'查看' + group.label + '来往明细'} onClick={() => openRow(group)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRow(group); } }}><td>{group.label}</td><td className="income">{store.privacy ? '****' : money(got, true)}</td><td className="expense">{store.privacy ? '****' : money(sentAmount, true)}</td><td className={got === sentAmount ? '' : got > sentAmount ? 'income' : 'expense'}>{store.privacy ? '****' : money(got - sentAmount, true)}</td><td><Icon name="ChevronRight" size={18}/></td></tr>; })}</tbody></table></div></section>
  </div>;
}
