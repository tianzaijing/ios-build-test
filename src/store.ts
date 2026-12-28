import { useSyncExternalStore } from 'react';
import { createSeed, validateStore, type Store } from './domain';
declare global { interface Window { __renqingSubscribeStore?: (listener: () => void) => () => void } }
const KEY = 'renqing-ledger-v1';
let data: Store;
let startupError = '';
try { const raw = localStorage.getItem(KEY); data = raw ? validateStore(JSON.parse(raw)) : createSeed(); }
catch { data = createSeed(); startupError = '本机存储未能正常读取，原数据未被覆盖。请先通过数据管理导出备份，再检查浏览器存储权限。'; }
const listeners = new Set<() => void>();
export function updateStore(updater: (old: Store) => Store) {
  const next = updater(data);
  const clean = validateStore(next);
  localStorage.setItem(KEY, JSON.stringify(clean));
  data = clean;
  listeners.forEach(fn => fn());
}
export function useStore() { return useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => data); }
export const getStore = () => data;
export const getValidatedStore = (value: unknown) => validateStore(value);
export const subscribeStore = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
window.__renqingSubscribeStore = subscribeStore;
export function refreshStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    data = validateStore(JSON.parse(raw));
    listeners.forEach(fn => fn());
    return true;
  } catch {
    return false;
  }
}
export const getStartupError = () => startupError;
window.addEventListener('storage', e => { if (e.key === KEY && e.newValue) { try { data = validateStore(JSON.parse(e.newValue)); listeners.forEach(fn => fn()); } catch { /* Keep the last valid state. */ } } });
