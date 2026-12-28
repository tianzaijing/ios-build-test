import { Capacitor } from '@capacitor/core';
import { addDays, type Reminder } from './domain.ts';
export const isNative = Capacitor.isNativePlatform();
export function backupFilename(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00';
  return `人情账簿-完整备份-${get('year')}-${get('month')}-${get('day')}-${get('hour')}${get('minute')}${get('second')}.json`;
}
export function getShareDestination(packageName = '') {
  const pkg = packageName.toLowerCase();
  if (pkg.includes('quark')) return '夸克';
  if (pkg.includes('baidu') || pkg.includes('netdisk')) return '百度网盘';
  if (!packageName) return '';
  return packageName.split('.').filter(Boolean).at(-1) || packageName;
}
export type BackupImportResult = { name: string; size: number; data: string; mimeType: string };
export async function pickBackupFile(): Promise<BackupImportResult> {
  if (isNative) {
    const { BackupImport } = await import('./backupImport');
    const picked = await BackupImport.pickBackup();
    if (!picked.name.toLowerCase().endsWith('.json') && !picked.mimeType.toLowerCase().includes('json')) {
      throw new Error('请选择人情账簿 JSON 备份文件（.json）');
    }
    if (!Number.isFinite(picked.size) || picked.size <= 0 || picked.size > 50 * 1024 * 1024) {
      throw new Error('备份文件为空或超过 50 MB');
    }
    return { name: picked.name, size: picked.size, data: picked.base64, mimeType: picked.mimeType || 'application/json' };
  }
  throw new Error('请使用设备上的文件选择器导入备份');
}
export type BackupShareResult = { saved: true; sharedTo?: string; canceled?: boolean; shareUnavailable?: boolean; shareError?: string };
const asBlob = (data: Blob | Uint8Array | string, mime: string) => data instanceof Blob
  ? data
  : new Blob([typeof data === 'string' ? data : new Uint8Array(data).buffer], { type: mime });
const asBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve((reader.result as string).split(',')[1]);
  reader.onerror = () => reject(reader.error || new Error('无法读取备份文件'));
  reader.readAsDataURL(blob);
});
/** Save the backup locally first. A successful share means it was handed to the chosen app, not uploaded to its cloud. */
export async function saveBackupAndShare(name: string, data: Blob | Uint8Array | string): Promise<BackupShareResult> {
  const blob = asBlob(data, 'application/json;charset=utf-8');
  if (isNative) {
    const { BackupImport } = await import('./backupImport');
    const base64 = await asBase64(blob);
    try {
      const result = await BackupImport.saveAndShareBackup({ name, base64 });
      if (!result.saved) throw new Error('备份未能保存到本机，请重试');
      return { saved: true, canceled: result.canceled, shareError: result.shareError };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/cancel/i.test(message)) return { saved: true, canceled: true };
      throw error;
    }
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.style.display = 'none';
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  try {
    if (!navigator.share) return { saved: true, shareUnavailable: true };
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && !navigator.canShare({ files: [file] })) return { saved: true, shareUnavailable: true };
    await navigator.share({ title: '人情账簿完整备份', files: [file] });
    return { saved: true };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return { saved: true, canceled: true };
    const message = error instanceof Error ? error.message : String(error);
    return { saved: true, shareError: message };
  }
}
export async function saveFile(name: string, data: Blob | Uint8Array | string, mime = 'application/octet-stream') {
  const blob = asBlob(data, mime);
  if (isNative) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem'); const { Share } = await import('@capacitor/share');
    const base64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve((reader.result as string).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(blob); });
    const result = await Filesystem.writeFile({ path: name, data: base64, directory: Directory.Cache });
    await Share.share({ title: name, url: result.uri, dialogTitle: '保存或分享人情账簿' });
  } else {
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
export function notificationId(id: string) { let hash = 0; for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0; return Math.abs(hash) || 1; }
export async function scheduleReminder(r: Reminder) {
  if (!isNative) return '';
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.cancel({ notifications: [{ id: notificationId(r.id) }] });
  if (r.done) return '';
  const at = new Date(`${addDays(r.date, -r.advance)}T09:00:00+08:00`);
  if (at <= new Date()) return '提醒已保存，预定通知时间已经过去，可查看日历';
  const permission = await LocalNotifications.requestPermissions();
  if (permission.display !== 'granted') return '提醒已保存；系统通知未获授权，可在系统设置中开启';
  await LocalNotifications.schedule({ notifications: [{ id: notificationId(r.id), title: `别忘了，${r.name}`, body: `${r.date} · ${r.note || '一份心意，一份惦记'}`, schedule: { at }, extra: { reminderId: r.id } }] });
  return '提醒已保存，将通过安卓系统通知提醒你';
}
export async function cancelReminder(id: string) { if (isNative) { const { LocalNotifications } = await import('@capacitor/local-notifications'); await LocalNotifications.cancel({ notifications: [{ id: notificationId(id) }] }); } }
export function reminderCalendar(reminders: Reminder[]) {
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Renqing Ledger//ZH','CALSCALE:GREGORIAN'];
  for (const r of reminders) lines.push('BEGIN:VEVENT',`UID:${r.id}@renqing.local`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,`DTSTART;VALUE=DATE:${r.date.replace(/-/g, '')}`,`DTEND;VALUE=DATE:${addDays(r.date, 1).replace(/-/g, '')}`,`SUMMARY:${esc(r.name)}`,`DESCRIPTION:${esc(r.note)}`,'BEGIN:VALARM',`TRIGGER:-P${r.advance}D`,'ACTION:DISPLAY',`DESCRIPTION:${esc(r.name)}`,'END:VALARM','END:VEVENT');
  lines.push('END:VCALENDAR'); return lines.join('\r\n');
}
