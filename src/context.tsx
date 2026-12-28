import { createContext, useContext, type ReactNode } from 'react';
import type { Page } from './domain';
export interface ModalOptions { title: string; description?: string; content: ReactNode; wide?: boolean }
export interface AppContextValue {
  page: Page; param: string; navigate: (page: Page, param?: string) => void;
  open: (modal: ModalOptions) => void; close: () => void;
  notify: (message: string, error?: boolean) => void; canEdit: boolean; search: string; setSearch: (s: string) => void;
}
export const AppContext = createContext<AppContextValue>(null!);
export const useApp = () => useContext(AppContext);
