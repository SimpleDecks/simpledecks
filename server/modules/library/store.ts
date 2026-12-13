import { randomUUID } from 'node:crypto';
import { BUILTIN_LAYOUT_SOURCES } from '../../../src/domain/index.js';
import { DEMO_DECK_SOURCES } from '../../../src/ui/demo-content.js';

export interface StoredDeck {
  readonly id: string;
  readonly ownerId: string;
  readonly folderName: string;
  readonly slug: string;
  readonly title: string;
  readonly defaultLayout: string;
  readonly mdxContent: string;
  readonly revision: number;
  readonly updatedAt: string;
}

export class RevisionConflictError extends Error {
  public readonly expectedRevision: number;
  public readonly currentRevision: number;

  constructor(expectedRevision: number, currentRevision: number) {
    super(
      `Conflito de revisão: esperado ${expectedRevision}, atual ${currentRevision}. Recarregue o deck antes de salvar.`,
    );
    this.name = 'RevisionConflictError';
    this.expectedRevision = expectedRevision;
    this.currentRevision = currentRevision;
  }
}

export class InMemoryLibraryStore {
  private readonly decks = new Map<string, StoredDeck>();

  public listTemplates(): readonly { readonly key: string; readonly mdxContent: string }[] {
    return Object.entries(DEMO_DECK_SOURCES).map(([key, mdxContent]) => ({
      key,
      mdxContent,
    }));
  }

  public listBuiltinLayouts(): Readonly<Record<string, string>> {
    return BUILTIN_LAYOUT_SOURCES;
  }

  public listDecksByOwner(ownerId: string): readonly StoredDeck[] {
    return Array.from(this.decks.values()).filter((d) => d.ownerId === ownerId);
  }

  public getDeck(ownerId: string, deckId: string): StoredDeck | null {
    const found = this.decks.get(deckId);
    if (!found || found.ownerId !== ownerId) {
      return null;
    }
    return found;
  }

  public createDeck(input: {
    readonly ownerId: string;
    readonly folderName: string;
    readonly slug: string;
    readonly title: string;
    readonly defaultLayout: string;
    readonly mdxContent: string;
  }): StoredDeck {
    const deck: StoredDeck = {
      id: randomUUID(),
      ownerId: input.ownerId,
      folderName: input.folderName,
      slug: input.slug,
      title: input.title,
      defaultLayout: input.defaultLayout,
      mdxContent: input.mdxContent,
      revision: 1,
      updatedAt: new Date().toISOString(),
    };
    this.decks.set(deck.id, deck);
    return deck;
  }

  public updateDeck(input: {
    readonly ownerId: string;
    readonly deckId: string;
    readonly expectedRevision: number;
    readonly title?: string;
    readonly defaultLayout?: string;
    readonly mdxContent: string;
  }): StoredDeck | null {
    const existing = this.getDeck(input.ownerId, input.deckId);
    if (!existing) {
      return null;
    }
    if (existing.revision !== input.expectedRevision) {
      throw new RevisionConflictError(input.expectedRevision, existing.revision);
    }
    const updated: StoredDeck = {
      ...existing,
      title: input.title ?? existing.title,
      defaultLayout: input.defaultLayout ?? existing.defaultLayout,
      mdxContent: input.mdxContent,
      revision: existing.revision + 1,
      updatedAt: new Date().toISOString(),
    };
    this.decks.set(updated.id, updated);
    return updated;
  }
}
