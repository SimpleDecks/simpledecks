// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { locateMdxBlockRange } from '../editor/source-locator.js';
import { createCodeEditorSurface } from './code-editor-surface.js';

describe('CodeEditorSurface — sincronização Click-to-Source e alinhamento do backdrop (Spec 04)', () => {
  it('sincroniza largura do backdrop com textarea.clientWidth, destaca apenas as linhas exatas e seleciona o range', () => {
    const surface = createCodeEditorSurface();
    document.body.append(surface.root);

    const mdx = [
      '---',
      'title: Demo',
      '---',
      '',
      ':: t',
      '# Título Longo Para Testar Quebra de Linha e Barra de Rolagem',
      '',
      ':: a',
      '- Primeiro item bem comprido que normalmente quebraria diferente sem sincronizar clientWidth',
      '- Segundo item final do bloco',
      '',
      ':: b',
      'Outro bloco',
    ].join('\n');

    surface.setValue(mdx);

    // Simula largura útil do textarea descontando barra de rolagem vertical (ex.: 344px vs 360px)
    Object.defineProperty(surface.textarea, 'clientWidth', { value: 344, configurable: true });
    Object.defineProperty(surface.textarea, 'clientHeight', { value: 420, configurable: true });

    const match = locateMdxBlockRange(surface.textarea.value, 0, 'a');
    surface.revealRange(match, ':: a · L8–L10');

    const backdrop = surface.root.querySelector<HTMLElement>('.sd-editor-backdrop');
    expect(backdrop).not.toBeNull();
    expect(backdrop?.style.width).toBe('344px');
    expect(backdrop?.style.height).toBe('420px');

    const highlighted = Array.from(
      surface.root.querySelectorAll<HTMLElement>('.sd-code-hl'),
    ).map((node) => Number(node.dataset['line']));
    expect(highlighted).toEqual([8, 9, 10]);

    expect(surface.textarea.selectionStart).toBe(match.startOffset);
    expect(surface.textarea.selectionEnd).toBe(match.endOffset);
    expect(
      surface.textarea.value.slice(surface.textarea.selectionStart, surface.textarea.selectionEnd),
    ).toBe(
      ':: a\n- Primeiro item bem comprido que normalmente quebraria diferente sem sincronizar clientWidth\n- Segundo item final do bloco',
    );
    expect(surface.syncChipEl.hidden).toBe(false);
    expect(surface.syncChipEl.textContent).toBe(':: a · L8–L10');

    surface.root.remove();
  });
});
