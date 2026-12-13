// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { isSafeLinkUrl } from '../domain/url-safety.js';
import {
  createAboutModalNodes,
  getAboutModalContent,
  SIMPLEDECKS_GUIDE_URL,
} from './about-modal.js';

describe('Modal Sobre o SimpleDecks', () => {
  it('entrega narrativa enxuta sobre simplicidade, Markdown e agentes de IA em PT e EN', () => {
    for (const locale of ['pt', 'en'] as const) {
      const content = getAboutModalContent(locale);
      const combined = [
        content.lead,
        content.architecture,
        ...content.highlights.map((h) => `${h.label} ${h.detail}`),
      ].join(' ');

      expect(combined).toContain('SimpleDecks');
      expect(combined).not.toContain('SimpleDeck Web');
      expect(combined).toContain('Markdown');
      expect(combined).toMatch(/\.mdx/);
      expect(combined).toMatch(/\.mdl/);
      expect(combined).toMatch(/IA|AI/);
      expect(content.highlights).toHaveLength(3);
      expect(content.guideUrl).toBe(SIMPLEDECKS_GUIDE_URL);
      expect(isSafeLinkUrl(content.guideUrl)).toBe(true);
      expect(content.guideUrl).toContain('docs/GUIA_FUNCIONALIDADES.md');
    }
  });

  it('renderiza nós DOM seguros com link externo protegido para o Guia Completo de Funcionalidades', () => {
    const container = document.createElement('div');
    container.append(...createAboutModalNodes('pt'));

    const link = container.querySelector<HTMLAnchorElement>('a.sd-about-guide-link');
    expect(link).not.toBeNull();
    expect(link?.href).toBe(SIMPLEDECKS_GUIDE_URL);
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toBe('noopener noreferrer');
    expect(link?.textContent).toContain('Guia Completo de Funcionalidades');

    const items = container.querySelectorAll('ul.sd-about-highlights li');
    expect(items).toHaveLength(3);
  });
});
