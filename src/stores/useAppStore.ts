import { create } from 'zustand';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '../types/models';

export interface DeletedNoteUndo {
  id: string;
  title: string;
}

interface AppState {
  isReady: boolean;
  settings: AppSettings;
  dataVersion: number;
  lastDeletedNote: DeletedNoteUndo | null;
  /** Currently selected folder (collection) on the Notes tab; null = All. */
  selectedCollectionId: string | null;
  setReady: (ready: boolean) => void;
  setSettings: (settings: Partial<AppSettings>) => void;
  bumpDataVersion: () => void;
  setLastDeletedNote: (deleted: DeletedNoteUndo | null) => void;
  setSelectedCollectionId: (id: string | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  isReady: false,
  settings: DEFAULT_APP_SETTINGS,
  dataVersion: 0,
  lastDeletedNote: null,
  selectedCollectionId: null,
  setReady: (isReady) => set({ isReady }),
  setSettings: (partial) =>
    set((state) => ({
      settings: { ...state.settings, ...partial },
    })),
  bumpDataVersion: () => set((state) => ({ dataVersion: state.dataVersion + 1 })),
  setLastDeletedNote: (lastDeletedNote) => set({ lastDeletedNote }),
  setSelectedCollectionId: (selectedCollectionId) => set({ selectedCollectionId }),
}));
