interface DirectoryHandleLike {
  readonly name: string;
  entries(): AsyncIterable<[string, FileSystemHandleLike]>;
}

interface FileSystemHandleLike {
  readonly kind: 'file' | 'directory';
  readonly name: string;
  getFile?: () => Promise<File>;
}

interface WindowWithDirectoryPicker {
  showDirectoryPicker?: () => Promise<DirectoryHandleLike>;
}

export interface ImportedLocalFolderResult {
  readonly folderName: string;
  readonly decks: Readonly<Record<string, string>>;
  readonly layouts: Readonly<Record<string, string>>;
}

export function isLocalFolderPickerSupported(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const win = window as unknown as WindowWithDirectoryPicker;
  return typeof win.showDirectoryPicker === 'function';
}

export async function pickLocalProjectFolder(): Promise<ImportedLocalFolderResult | null> {
  if (!isLocalFolderPickerSupported()) {
    return null;
  }
  const win = window as unknown as WindowWithDirectoryPicker;
  if (!win.showDirectoryPicker) {
    return null;
  }

  const dirHandle = await win.showDirectoryPicker();
  const decks: Record<string, string> = {};
  const layouts: Record<string, string> = {};

  for await (const [entryName, handle] of dirHandle.entries()) {
    if (handle.kind !== 'file' || !handle.getFile) {
      continue;
    }
    const lower = entryName.toLowerCase();
    if (!lower.endsWith('.mdx') && !lower.endsWith('.mdl')) {
      continue;
    }
    const file = await handle.getFile();
    const content = await file.text();
    if (lower.endsWith('.mdx')) {
      decks[entryName] = content;
    } else {
      layouts[entryName] = content;
    }
  }

  return {
    folderName: dirHandle.name,
    decks,
    layouts,
  };
}
