export interface AccountSession { accessToken: string; refreshToken: string; expiresIn: number; account: { id: string; email: string; displayName: string; isAdmin: boolean } }
export interface CloudFamily { id: string; name: string; revision: number | string; updated_at?: string; role?: 'owner'|'editor'|'viewer'; store?: unknown; store_json?: unknown }

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const SESSION_KEY = 'renqing-account-v1';
const REVISION_KEY = 'renqing-cloud-family-v1';
let session: AccountSession | null = readSession();
let refreshPromise: Promise<void> | null = null;
let syncing: Promise<{ revision: number; updated_at: string }> | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let applyingRemote = false;
let dirty = false;
let lastSync = '';
let syncError = '';
let familyCache: Record<string, unknown> | null = null;
let syncStarted = false;
let syncCleanup: (() => void) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

function readSession(): AccountSession | null { try { const value = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); return value?.accessToken && value?.refreshToken ? value : null; } catch { return null; } }
function readRevision(familyId: string) { try { const state = JSON.parse(localStorage.getItem(REVISION_KEY) || '{}'); return state[familyId] || 0; } catch { return 0; } }
function saveRevision(familyId: string, revision: number | string) { const value = JSON.parse(localStorage.getItem(REVISION_KEY) || '{}'); value[familyId] = Number(revision); localStorage.setItem(REVISION_KEY, JSON.stringify(value)); }
function saveSession(value: AccountSession | null) { session = value; if (value) localStorage.setItem(SESSION_KEY, JSON.stringify(value)); else localStorage.removeItem(SESSION_KEY); emit(); }

async function rawRequest<T>(path: string, body?: unknown, authenticated = true, method = 'POST'): Promise<T> {
  const headers: Record<string,string> = { 'Content-Type': 'application/json' };
  if (authenticated && session?.accessToken) headers.Authorization = `Bearer ${session.accessToken}`;
  const response = await fetch(`${API_BASE}/api${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error || `请求失败（${response.status}）`), { status: response.status, revision: payload.revision });
  return payload as T;
}

async function refresh() {
  if (!session) throw new Error('请先登录云端账号');
  if (!refreshPromise) {
    const current = session;
    refreshPromise = rawRequest<AccountSession>('/auth/refresh', { refreshToken: current.refreshToken }, false).then(saveSession).catch(error => { saveSession(null); throw error; }).finally(() => { refreshPromise = null; });
  }
  await refreshPromise;
}

export async function apiRequest<T>(path: string, body?: unknown, method = 'POST', authenticated = true): Promise<T> {
  try { return await rawRequest<T>(path, body, authenticated, method); }
  catch (error) { if (authenticated && (error as {status?:number}).status === 401 && session) { await refresh(); return rawRequest<T>(path, body, true, method); } throw error; }
}
export const getSession = () => session;
export const getCloudFamily = () => familyCache;
export const getLastSync = () => lastSync;
export const getSyncError = () => syncError;
export const isDirty = () => dirty;
export function subscribeAccount(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); }
export async function registerAccount(input: { email: string; password: string; displayName: string }) { const value = await apiRequest<AccountSession>('/auth/register', input, 'POST', false); saveSession(value); return value; }
export async function loginAccount(input: { email: string; password: string }, admin = false) { const value = await apiRequest<AccountSession>(admin ? '/admin/session' : '/auth/login', input, 'POST', false); saveSession(value); return value; }
export async function logoutAccount() { if (session) await apiRequest('/auth/logout', {}, 'POST').catch(() => {}); saveSession(null); familyCache = null; dirty = false; syncError = ''; emit(); }
export async function loadCloudFamily() { if (!session) return null; const value = await apiRequest<CloudFamily | {familyId:null}>('/sync', undefined, 'GET'); familyCache = 'familyId' in value && !value.familyId ? null : value as unknown as Record<string,unknown>; return familyCache; }

export async function createCloudFamily(name: string, store: unknown) {
  if (!session) throw new Error('请先登录账号');
  const family = await apiRequest<CloudFamily>('/sync/create-family', { name, store });
  familyCache = { ...family, store };
  saveRevision(family.id, family.revision);
  dirty = false; syncError = ''; lastSync = new Date().toISOString(); emit();
  return family;
}

export async function replaceCloudStore(store: unknown) {
  if (!session || !familyCache || familyCache.role !== 'owner') throw new Error('只有家庭创建者可以替换云端账本');
  const id = String(familyCache.id);
  const result = await apiRequest<{revision:number;updated_at:string}>('/sync', { familyId: id, baseRevision: readRevision(id), store });
  familyCache = { ...familyCache, store, revision: result.revision, updated_at: result.updated_at };
  saveRevision(id, result.revision); dirty = false; syncError = ''; lastSync = result.updated_at; emit();
}

export async function restoreCloudStore(family: Record<string,unknown>) {
  const id = String(family.id);
  familyCache = family;
  applyingRemote = true;
  try {
    const module = await import('./store');
    module.updateStore(() => module.getValidatedStore(family.store));
    saveRevision(id, family.revision as number | string);
    dirty = false; syncError = ''; lastSync = new Date().toISOString();
  } finally { applyingRemote = false; emit(); }
}

async function pushLocal() {
  const family = familyCache;
  if (!session || !family || !dirty || applyingRemote) return;
  const id = String(family.id);
  try {
    const request = apiRequest<{revision:number;updated_at:string}>('/sync', { familyId: id, baseRevision: readRevision(id), store: (await import('./store')).getStore() });
    syncing = request;
    const result = await request;
    saveRevision(id, result.revision);
    family.revision = result.revision;
    family.updated_at = result.updated_at;
    dirty = false; syncError = ''; lastSync = result.updated_at;
  } catch (error) {
    syncError = (error as Error).message;
    if ((error as {status?: number}).status === 409 && session) {
      try { familyCache = await rawRequest<Record<string,unknown>>('/sync', undefined, true, 'GET'); } catch { /* Keep the conflict message if the refresh also fails. */ }
    }
  }
  finally { syncing = null; emit(); }
}

export async function syncNow() {
  if (!session || !familyCache) return;
  if (syncing) await syncing;
  if (dirty) { await pushLocal(); return; }
  try {
    const current = familyCache;
    const remote = await apiRequest<Record<string,unknown>>('/sync', undefined, 'GET');
    if (!remote.familyId || remote.familyId !== current.id) throw new Error('家庭云账本已变更，请联系家庭管理员');
    if (Number(remote.revision) > readRevision(String(remote.familyId))) {
      familyCache = remote;
      applyingRemote = true;
      try { const module = await import('./store'); module.updateStore(() => module.getValidatedStore(remote.store)); saveRevision(String(remote.familyId), remote.revision as number); }
      finally { applyingRemote = false; }
    }
    dirty = false; syncError = ''; lastSync = String(remote.updated_at || new Date().toISOString());
  } catch (error) { syncError = (error as Error).message; }
  emit();
}

export function startCloudSync(markLocalDirty: () => void) {
  if (syncStarted) return () => {};
  syncStarted = true;
  const mark = () => {
    if (applyingRemote || !session || !familyCache) return;
    dirty = true; syncError = ''; emit();
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => { void pushLocal(); }, 800);
  };
  const unsubscribe = (window as Window & { __renqingSubscribeStore?: (listener: () => void) => () => void }).__renqingSubscribeStore?.(mark);
  const poll = setInterval(() => { if (!dirty) void syncNow(); else void pushLocal(); }, 20000);
  window.addEventListener('online', markLocalDirty);
  if (session && familyCache) void syncNow();
  syncCleanup = () => { syncStarted = false; syncCleanup = null; if (pendingTimer) clearTimeout(pendingTimer); clearInterval(poll); unsubscribe?.(); window.removeEventListener('online', markLocalDirty); };
  return syncCleanup;
}

export async function inviteMember(email: string, role: 'editor'|'viewer') { return apiRequest('/family/invitations', { email, role }); }
export async function loadAdminOverview() { return apiRequest<Record<string,unknown>>('/admin/overview', undefined, 'GET'); }
export async function loadAdminFamilies() { return apiRequest<Record<string,unknown>[]>('/admin/families', undefined, 'GET'); }
export async function setAccountDisabled(id: string, disabled: boolean) { return apiRequest(`/admin/accounts/${encodeURIComponent(id)}/status`, { disabled }, 'PUT'); }
export const getApiBase = () => API_BASE;
