import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { BUILTIN_LAYOUT_SOURCES } from '../domain/index.js';
import { DEMO_DECK_SOURCES } from '../ui/demo-content.js';
import {
  collectReferencedAssets,
  exportSimpleDeckZip,
  fetchReferencedAssets,
  importSimpleDeckZip,
  rewriteAssetReferences,
  uploadImportedAssets,
} from './zip-package.js';

describe('Pacote portável .simpledeck.zip (Spec 02 §2.3 / Round-trip)', () => {
  it('preserva byte-a-byte deck.mdx, layouts/*.mdl referenciados e assets no round-trip', async () => {
    const deckSource = DEMO_DECK_SOURCES['apresentacao-exemplo/visao-geral.mdx'] ?? '';
    const sampleAsset = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const zipBytes = await exportSimpleDeckZip({
      name: 'visao-geral',
      deckSource,
      layoutSources: BUILTIN_LAYOUT_SOURCES,
      assets: { 'logo.png': sampleAsset },
      exportedAt: '2026-12-09T12:00:00.000Z',
    });

    // Assinatura ZIP PK\x03\x04
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);

    const restored = await importSimpleDeckZip(zipBytes);
    expect(restored.manifest.schemaVersion).toBe('1.0');
    expect(restored.manifest.name).toBe('visao-geral');
    expect(restored.manifest.defaultLayout).toBe('painel_ia.mdl');
    expect(restored.deckSource).toBe(deckSource);

    // Deve incluir capa.mdl (override), painel_ia.mdl (default_layout) e duas-colunas.mdl (override)
    expect(Object.keys(restored.layouts).sort()).toEqual([
      'capa.mdl',
      'duas-colunas.mdl',
      'painel_ia.mdl',
    ]);
    expect(restored.layouts['painel_ia.mdl']).toBe(BUILTIN_LAYOUT_SOURCES['painel_ia.mdl']);
    expect(restored.assets['logo.png']).toEqual(sampleAsset);
  });

  it('rejeita arquivos sem assinatura ZIP válida', async () => {
    const notZip = new TextEncoder().encode('isto nao e um arquivo zip');
    await expect(importSimpleDeckZip(notZip)).rejects.toThrow(/assinatura ZIP/i);
  });

  it('bloqueia pacotes ZIP com path traversal (Zip Slip)', async () => {
    const evilZip = new JSZip();
    evilZip.file('deck.mdx', '# Ola');
    evilZip.file('../segredo.txt', 'payload');
    const bytes = await evilZip.generateAsync({ type: 'uint8array' });

    await expect(importSimpleDeckZip(bytes)).rejects.toThrow(/Entrada insegura/i);
  });

  it('coleta assets referenciados em Markdown (inclusive blockquote) e bgimage dos layouts usados', () => {
    const deck = [
      '---',
      'title: Deck com imagens',
      'default_layout: capa-foto.mdl',
      '---',
      '::: t',
      '# Capa',
      ':::',
      '::: c',
      '![Gráfico](assets/grafico-q1.png)',
      '',
      '> ![Citação](./assets/selo.webp)',
      '',
      '![Externa](https://example.org/externa.png)',
      ':::',
    ].join('\n');

    const layouts: Record<string, string> = {
      'capa-foto.mdl': [
        '[ t | t ]',
        '[ c | c ]',
        '',
        'default.bgimage="assets/fundo-capa.jpg"',
        'c.bgimage="assets/textura-card.png"',
      ].join('\n'),
      'nao-usado.mdl': [
        '[ a | a ]',
        '',
        'default.bgimage="assets/ignorar.png"',
      ].join('\n'),
    };

    expect(collectReferencedAssets(deck, layouts)).toEqual([
      'fundo-capa.jpg',
      'grafico-q1.png',
      'selo.webp',
      'textura-card.png',
    ]);
  });

  it('carrega assets disponíveis na exportação e faz upload com reescrita de nomes sanitizados na importação', async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fetched = await fetchReferencedAssets(['ok.png', 'faltando.png'], async (name) => {
      if (name === 'ok.png') {
        return pngBytes;
      }
      return null;
    });
    expect(Object.keys(fetched)).toEqual(['ok.png']);

    const summary = await uploadImportedAssets(
      {
        'Minha Foto.PNG': pngBytes,
        'falha.png': pngBytes,
      },
      async (name) => {
        if (name === 'Minha Foto.PNG') {
          return 'assets/minha-foto.png';
        }
        return null;
      },
    );

    expect(summary.uploaded).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.pathMap).toEqual({
      'assets/Minha Foto.PNG': 'assets/minha-foto.png',
    });

    const rewrittenMdx = rewriteAssetReferences(
      '![Foto](./assets/Minha Foto.PNG)\n![Outra](assets/Minha Foto.PNG)',
      summary.pathMap,
    );
    expect(rewrittenMdx).toBe('![Foto](assets/minha-foto.png)\n![Outra](assets/minha-foto.png)');

    const rewrittenMdl = rewriteAssetReferences(
      'default.bgimage="assets/Minha Foto.PNG"',
      summary.pathMap,
    );
    expect(rewrittenMdl).toBe('default.bgimage="assets/minha-foto.png"');
  });
});
