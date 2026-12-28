import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useApp } from './context';
import { getStore, updateStore } from './store';
import { validateStore } from './domain';
import { saveFile } from './platform';
import { today } from './domain';
import { Avatar, Field, Icon, PageHeading, Pill, SectionHeading } from './ui';
import {
  createCloudFamily, getCloudFamily, getLastSync, getSession, getSyncError, inviteMember,
  loadAdminFamilies, loadAdminOverview, loadCloudFamily, loginAccount, logoutAccount,
  registerAccount, restoreCloudStore, setAccountDisabled, startCloudSync, subscribeAccount,
  syncNow, replaceCloudStore,
} from './account';

function saveLocalRecovery() { return saveFile(`人情账簿-云同步前本机恢复备份-${today()}.json`, JSON.stringify(getStore(), null, 2), 'application/json;charset=utf-8'); }

export function AccountPage() {
  const { navigate, notify } = useApp();
  const session = useSyncExternalStore(subscribeAccount, getSession, getSession);
  const [registering, setRegistering] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [familyName, setFamilyName] = useState('我们的小家');
  const [family, setFamily] = useState(getCloudFamily());
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor'|'viewer'>('editor');
  const [busy, setBusy] = useState(false);
  const [lastSync, setLastSync] = useState(getLastSync());
  const [syncError, setSyncError] = useState(getSyncError());
  const [localAvailable, setLocalAvailable] = useState(false);

  useEffect(() => {
    if (!session) { setFamily(null); return; }
    let alive = true;
    let stopSync: (() => void) | undefined;
    void loadCloudFamily().then(value => {
      if (!alive) return;
      setFamily(value);
      if (value) {
        setLocalAvailable(true);
        stopSync = startCloudSync(() => { void syncNow(); });
      }
    }).catch(error => { if (alive) notify((error as Error).message, true); });
    return () => { alive = false; };
  }, [session?.account.id]);
  useEffect(() => { const unsubscribe = subscribeAccount(() => { setLastSync(getLastSync()); setSyncError(getSyncError()); setFamily(getCloudFamily()); }); return () => { unsubscribe(); }; }, []);

  async function submitAccount(event: FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      if (registering) await registerAccount({ email, password, displayName });
      else await loginAccount({ email, password });
      const remote = await loadCloudFamily(); setFamily(remote); setPassword('');
      if (remote) setLocalAvailable(true);
      notify(registering ? '账号已创建并登录' : '登录成功');
    } catch (error) { notify((error as Error).message, true); }
    finally { setBusy(false); }
  }

  async function createFamily() {
    setBusy(true);
    try { const result = await createCloudFamily(familyName.trim() || '我们的小家', getStore()); setFamily({ ...result, store: getStore() }); setLocalAvailable(false); notify('已创建家庭云账本，本机记录开始同步'); }
    catch (error) { notify((error as Error).message, true); }
    finally { setBusy(false); }
  }

  async function useCloudCopy() {
    if (!family?.store) return;
    setBusy(true);
    try { await saveLocalRecovery(); await restoreCloudStore(family); setLocalAvailable(false); notify('已先保存本机恢复备份，再载入云端账本'); }
    catch (error) { notify(`本机账本未替换：${(error as Error).message}`, true); }
    finally { setBusy(false); }
  }

  async function publishLocalCopy() {
    if (!family) return;
    setBusy(true);
    try {
      await saveLocalRecovery();
      await replaceCloudStore(getStore());
      setFamily(getCloudFamily()); setLocalAvailable(false);
      notify('云端已使用本机账本替换；旧本机状态已下载备份');
    } catch (error) { notify(`云端账本未更改：${(error as Error).message}`, true); }
    finally { setBusy(false); }
  }

  async function invite() {
    setBusy(true);
    try { await inviteMember(inviteEmail, inviteRole); setInviteEmail(''); notify('家庭成员已添加，登录后即可使用云端账本'); }
    catch (error) { notify((error as Error).message, true); }
    finally { setBusy(false); }
  }

  async function sync() { setBusy(true); await syncNow(); setLastSync(getLastSync()); setSyncError(getSyncError()); setFamily(getCloudFamily()); setBusy(false); if (getSyncError()) notify(getSyncError(), true); else notify('云端账本已同步'); }

  if (!session) return <><PageHeading eyebrow="换手机，往来记录也随账号带走" title="账号与云同步" text="注册或登录后，在家庭成员之间安全同步同一本礼簿。"/><div className="account-layout"><section className="panel account-intro"><span className="account-mark"><Icon name="Cloud" size={30}/></span><h2>每份来往，都在你掌握之中。</h2><p>本机账本继续保留。只有登录并创建云端家庭后，才会开始同步；你可以随时导出完整 JSON 备份。</p><div className="account-points"><span><Icon name="ShieldCheck" size={17}/>密码加密保存</span><span><Icon name="RefreshCw" size={17}/>多设备自动同步</span><span><Icon name="Users" size={17}/>家庭成员分级权限</span></div></section><section className="panel account-form-card"><SectionHeading title={registering ? '创建新账号' : '登录人情账簿'} text={registering ? '使用邮箱和强密码注册；首次注册立即登录。' : '登录后可恢复云端账本或设置家庭同步。'}/><form className="account-form" onSubmit={submitAccount}>{registering&&<Field label="你的称呼"><input aria-label="注册姓名" autoComplete="name" required minLength={1} maxLength={80} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="怎么称呼你"/></Field>}<Field label="邮箱"><input aria-label="账号邮箱" type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></Field><Field label="密码"><input aria-label="账号密码" type="password" required minLength={10} maxLength={72} autoComplete={registering?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="至少 10 位"/></Field><button className="btn btn-primary" disabled={busy}>{busy?<Icon name="LoaderCircle" className="spin"/>:null}{registering?'注册并登录':'登录'}</button></form><button className="text-btn account-switch" onClick={()=>setRegistering(!registering)}>{registering?'已经有账号？去登录':'还没有账号？免费注册'}</button><div className="account-security"><Icon name="LockKeyhole" size={15}/>账号密码仅用于登录；云数据通过加密连接传输。</div></section></div><p className="account-local-note"><Icon name="HardDrive" size={16}/>当前设备的旧记录不会自动删除。登录后由你选择如何处理本机账本与云端账本。</p></>;

  return <><PageHeading eyebrow="多设备，一本账" title="账号与云同步" text="管理登录状态、家庭成员和云端账本。" action={session.account.isAdmin&&<button className="btn" onClick={()=>navigate('admin')}><Icon name="ShieldCheck" size={17}/>后台管理</button>}/><div className="account-signed-in"><Avatar name={session.account.displayName} color={2}/><div><strong>{session.account.displayName}</strong><small>{session.account.email}</small></div><Pill>{session.account.isAdmin?'系统管理员':'已登录'}</Pill><button className="btn" disabled={busy} onClick={async()=>{await logoutAccount();setFamily(null);setLocalAvailable(false);notify('已退出账号；本机账本仍保留');}}>退出登录</button></div>
    {!family?<section className="panel cloud-create-card"><span className="account-mark"><Icon name="CloudUpload" size={28}/></span><h2>从这台设备创建家庭云账本</h2><p>将当前本机账簿作为云端初始版本上传，不会清空本机资料。家庭成员登录后可以加入并同步。</p><Field label="家庭名称"><input aria-label="云家庭名称" maxLength={100} value={familyName} onChange={e=>setFamilyName(e.target.value)}/></Field><button className="btn btn-primary" disabled={busy||!familyName.trim()} onClick={()=>void createFamily()}>{busy?'正在安全上传…':'保留本机数据并创建云账本'}</button></section>:<>
      <section className="panel cloud-status-card"><div className="cloud-status-head"><span className="account-mark"><Icon name="Cloud" size={27}/></span><div><h2>{String(family.name)}</h2><small>家庭云账本 · {String(family.role)==='owner'?'创建者':String(family.role)==='viewer'?'只读成员':'记账成员'} · 版本 {String(family.revision)}</small></div><span className={`cloud-dot ${syncError?'offline':''}`}/></div><div className="cloud-status-meta"><span>{syncError?'等待处理同步问题':lastSync?`上次同步 ${new Date(lastSync).toLocaleString('zh-CN')}`:'已连接，等待同步'}</span><button className="btn" disabled={busy} onClick={()=>void sync()}><Icon name="RefreshCw" className={busy?'spin':''} size={16}/>立即同步</button></div>{syncError&&<div className="sync-error" role="alert"><Icon name="CircleAlert" size={16}/><span>{syncError}</span></div>}</section>
      {localAvailable&&<section className="panel sync-conflict-card"><Icon name="TriangleAlert" size={20}/><div><strong>这台设备和云端都有本机资料</strong><p>请选择要使用的版本。开始处理前，会先将当前本机账本下载成恢复备份。</p></div><div><button className="btn btn-primary" disabled={busy} onClick={()=>void useCloudCopy()}>载入云端账本</button>{family.role==='owner'&&<button className="btn" disabled={busy} onClick={()=>void publishLocalCopy()}>用本机账本更新云端</button>}</div></section>}
      {family.role==='owner'&&<section className="panel account-members-card"><SectionHeading title="邀请家庭成员" text="对方先注册账号，再用注册邮箱添加到家庭。"/><div className="invite-form"><Field label="对方注册邮箱"><input aria-label="邀请邮箱" type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} placeholder="name@example.com"/></Field><Field label="家庭权限"><select aria-label="邀请权限" value={inviteRole} onChange={e=>setInviteRole(e.target.value as 'editor'|'viewer')}><option value="editor">可记账</option><option value="viewer">只查看</option></select></Field><button className="btn btn-primary" disabled={busy||!inviteEmail.includes('@')} onClick={()=>void invite()}>添加成员</button></div></section>}
    </>}</>;
}

export function AdminPage() {
  const { navigate, notify } = useApp();
  const session = useSyncExternalStore(subscribeAccount, getSession, getSession);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [overview, setOverview] = useState<Record<string,unknown>|null>(null);
  const [families, setFamilies] = useState<Record<string,unknown>[]>([]);
  const [busy, setBusy] = useState(false);
  async function load() { setBusy(true); try { const [a,f]=await Promise.all([loadAdminOverview(),loadAdminFamilies()]); setOverview(a); setFamilies(f); } catch(error) { notify((error as Error).message,true); } finally { setBusy(false); } }
  useEffect(()=>{if(session?.account.isAdmin)void load();},[session?.account.isAdmin]);
  async function login(event:FormEvent){event.preventDefault();setBusy(true);try{const value=await loginAccount({email,password},true);setPassword('');if(!value.account.isAdmin)throw new Error('当前账号没有管理员权限');await load();}catch(error){notify((error as Error).message,true);}finally{setBusy(false);}}
  async function toggle(id:string,disabled:boolean){try{await setAccountDisabled(id,disabled);await load();notify(disabled?'账号已停用':'账号已恢复');}catch(error){notify((error as Error).message,true);}}
  if(!session)return <><PageHeading eyebrow="仅限管理员" title="后台管理" text="账号、家庭云账本和同步服务管理。"/><section className="panel account-form-card admin-login-card"><form className="account-form" onSubmit={login}><Field label="管理员邮箱"><input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></Field><Field label="密码"><input type="password" required value={password} onChange={e=>setPassword(e.target.value)}/></Field><button className="btn btn-primary" disabled={busy}>管理员登录</button></form></section></>;
  if(!session.account.isAdmin)return <section className="panel account-form-card"><h2>无权访问管理后台</h2><p>当前登录账号不是系统管理员。</p><button className="btn" onClick={()=>navigate('account')}>返回账号与云同步</button></section>;
  const totals=overview as {accounts?:{total?:string;active?:string};families?:{total?:string;bytes?:string};recentAccounts?:Record<string,unknown>[]} | null;
  return <><PageHeading eyebrow="运营控制台" title="后台管理" text="只管理账号状态和同步健康信息，不在后台展示家庭私人账本明细。" action={<button className="btn" disabled={busy} onClick={()=>void load()}><Icon name="RefreshCw" className={busy?'spin':''} size={16}/>刷新数据</button>}/><div className="admin-metrics"><div className="panel"><span>注册账号</span><strong>{totals?.accounts?.total||'0'}</strong><small>正常 {totals?.accounts?.active||'0'}</small></div><div className="panel"><span>家庭云账本</span><strong>{totals?.families?.total||'0'}</strong><small>已用 {((Number(totals?.families?.bytes||0))/1024/1024).toFixed(1)} MB</small></div></div><section className="panel admin-section"><SectionHeading title="最近注册账号" text="最多显示最近 100 个账号；停用后将撤销现有登录会话。"/><div className="admin-table-wrap"><table className="entries-table admin-table"><thead><tr><th>账号</th><th>注册时间</th><th>最近登录</th><th>状态</th><th>操作</th></tr></thead><tbody>{(totals?.recentAccounts||[]).map(account=><tr key={String(account.id)}><td><strong>{String(account.display_name)}</strong><small>{String(account.email)} {account.is_admin?'· 管理员':''}</small></td><td>{account.created_at?new Date(String(account.created_at)).toLocaleDateString('zh-CN'):'—'}</td><td>{account.last_login_at?new Date(String(account.last_login_at)).toLocaleString('zh-CN'):'尚未登录'}</td><td><Pill tone={account.disabled_at?'muted':'income'}>{account.disabled_at?'已停用':'正常'}</Pill></td><td><button className={`btn ${account.disabled_at?'':'btn-danger-outline'}`} disabled={busy||account.id===session.account.id||!!account.is_admin} onClick={()=>void toggle(String(account.id),!account.disabled_at)}>{account.disabled_at?'恢复':'停用'}</button></td></tr>)}</tbody></table></div></section><section className="panel admin-section"><SectionHeading title="家庭云同步状态" text="后台只显示版本、空间和家庭创建者，不会读取礼簿内容。"/><div className="admin-table-wrap"><table className="entries-table admin-table"><thead><tr><th>家庭</th><th>创建账号</th><th>成员</th><th>版本 / 体积</th><th>最后同步</th></tr></thead><tbody>{families.map(family=><tr key={String(family.id)}><td>{String(family.name)}</td><td>{String(family.owner_email)}</td><td>{String(family.member_count)}</td><td>v{String(family.revision)} · {(Number(family.store_bytes||0)/1024).toFixed(0)} KB</td><td>{family.updated_at?new Date(String(family.updated_at)).toLocaleString('zh-CN'):'—'}</td></tr>)}</tbody></table></div></section></>;
}
