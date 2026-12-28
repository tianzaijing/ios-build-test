import { registerPlugin } from '@capacitor/core';

export const MAX_IMPORT_BYTES = 50 * 1024 * 1024;

export interface PickedBackup {
  name: string;
  mimeType: string;
  size: number;
  base64: string;
}
export interface SavedBackup { saved: boolean; location?: string; canceled?: boolean; shareError?: string }

interface BackupImportPlugin {
  pickBackup(): Promise<PickedBackup>;
  saveAndShareBackup(options: { name: string; base64: string }): Promise<SavedBackup>;
}

export const BackupImport = registerPlugin<BackupImportPlugin>('BackupImport');
