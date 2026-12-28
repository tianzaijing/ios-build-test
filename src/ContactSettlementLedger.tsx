import { useStore, updateStore } from './store';
import { contactBalance } from './contactIndex';
import { money } from './domain';
import { useApp } from './context';
import { SettlementForm } from './SettlementForm';
import { ConfirmContent, Icon, SectionHeading } from './ui';

export function ContactSettlementLedger({ contactId }: { contactId: string }) {
  const s = useStore();
  const { open, close, notify, canEdit } = useApp();
  const balance = contactBalance(s.entries, contactId, s.settlements);
  const rows = s.settlements.filter(r => r.contactId === contactId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  function remove(row: typeof rows[number]) {
    open({ title: '删除归还登记？', content: <ConfirmContent text={'将撤销 ' + row.date + ' 登记的归还金额；只改变差额，不改动原始收送礼记录。'} onClose={close} action={() => {
      try { updateStore(old => ({ ...old, settlements: old.settlements.filter(r => r.id !== row.id) })); close(); notify('已撤销归还冲抵，原始礼金记录不变'); }
      catch (error) { notify((error as Error).message, true); }
    }} /> });
  }
  const moneyOrHidden = (amount: number) => s.privacy ? '****' : '¥ ' + money(Math.abs(amount), true);
  return <>
    <section className="panel contact-ledger-summary"><div className="contact-ledger-summary-heading"><SectionHeading title="原始往来汇总" text="只统计真实收送礼记录，归还不计入往来次数" />{canEdit && balance.remaining > 0 && <button className="btn btn-primary settlement-add" onClick={() => open({ title: '登记已归还', description: '单独记录实际归还，不新增收礼或送礼。', content: <SettlementForm contactId={contactId} /> })}><Icon name="Wallet" size={16} />登记已归还</button>}</div>
      <div className="contact-summary-chips"><div><span>原始收礼</span><strong className="income">{s.privacy ? '****' : '¥ ' + money(balance.received, true)}</strong></div><div><span>原始送礼</span><strong className="expense">{s.privacy ? '****' : '¥ ' + money(balance.gifted, true)}</strong></div><div><span>原始收送差额</span><strong className={balance.grossBalance >= 0 ? 'income' : 'expense'}>{s.privacy ? '****' : balance.grossBalance >= 0 ? '¥ ' + money(balance.grossBalance, true) : '差我 ' + moneyOrHidden(balance.grossBalance)}</strong></div><div><span>已归还冲抵</span><strong className="settled-value">{s.privacy ? '****' : '− ¥ ' + money(balance.repaid, true)}</strong></div><div className="settlement-remaining"><span>剩余差额</span><strong className={balance.relation === 'owes-them' ? 'owe-contact' : balance.relation === 'owes-me' ? 'owes-me' : 'even-contact'}>{s.privacy ? '****' : balance.relation === 'owes-me' ? '差我 ' + moneyOrHidden(balance.balance) : balance.balance > 0 ? '差他 ¥ ' + money(balance.remaining, true) : '持平'}</strong></div></div>
    </section>
    <section className="panel settlement-history-panel"><SectionHeading title="已归还登记" text={rows.length + ' 条冲抵记录'} action={canEdit && balance.remaining > 0 && <button className="text-btn" onClick={() => open({ title: '继续登记已归还', content: <SettlementForm contactId={contactId} /> })}>继续登记 <Icon name="ArrowRight" size={14} /></button>} />
      {rows.length ? <div className="settlement-list">{rows.map((row, index) => <div className="settlement-row" key={row.id}><span className="settlement-number">{String(rows.length - index).padStart(2, '0')}</span><span className="settlement-date">{row.date.replaceAll('-', '.')}</span><span className="settlement-note">{row.note || '已登记归还'}</span><strong>{moneyOrHidden(row.amount)}</strong>{canEdit && <span className="settlement-actions"><button className="icon-btn" aria-label={'修改归还登记' + row.date} onClick={() => open({ title: '修改归还登记', content: <SettlementForm contactId={contactId} settlement={row} /> })}><Icon name="Pencil" size={15} /></button><button className="icon-btn danger-hover" aria-label={'删除归还登记' + row.date} onClick={() => remove(row)}><Icon name="Trash2" size={15} /></button></span>}</div>)}</div> : <div className="settlement-empty"><Icon name="Wallet" size={22} /><span>尚无归还冲抵。下方仍保留全部原始收送礼明细。</span></div>}
    </section>
  </>;
}
