// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { sanitizeSvgToElement } from './svg-sanitizer.js';

describe('Sanitizador estrito de SVG Mermaid (Spec 02 §1.2 / ADR-004)', () => {
  it('preserva SVG válido com elementos vetoriais e referências internas #id', () => {
    const cleanSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
      <defs>
        <marker id="arrow"><path d="M0 0 L10 5 L0 10 Z" /></marker>
      </defs>
      <style>.node { fill: #262421; }</style>
      <g class="node">
        <rect x="10" y="10" width="80" height="40" />
        <text x="50" y="35">MDX</text>
        <use href="#arrow" />
      </g>
    </svg>`;

    const el = sanitizeSvgToElement(cleanSvg, document);
    expect(el).not.toBeNull();
    expect(el?.tagName.toLowerCase()).toBe('svg');
    expect(el?.querySelector('rect')).not.toBeNull();
    expect(el?.querySelector('text')?.textContent).toBe('MDX');
    expect(el?.querySelector('use')?.getAttribute('href')).toBe('#arrow');
  });

  it('remove <script>, <iframe>, <img>, handlers on* e URIs javascript:, preservando texto seguro em <foreignObject> do Mermaid', () => {
    const maliciousSvg = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)" viewBox="0 0 100 100">
      <script>alert('xss')</script>
      <foreignObject width="100" height="100">
        <div xmlns="http://www.w3.org/1999/xhtml">
          <span class="nodeLabel" onclick="evil()">História da IA</span>
          <script>alert('nested')</script>
          <img src="x" onerror="steal()" />
          <iframe src="https://evil.example"></iframe>
        </div>
      </foreignObject>
      <rect x="0" y="0" width="50" height="50" onclick="steal()" style="fill:url(javascript:alert(1))" />
      <use href="javascript:alert(1)" />
      <text x="10" y="20">Seguro</text>
    </svg>`;

    const el = sanitizeSvgToElement(maliciousSvg, document);
    expect(el).not.toBeNull();
    expect(el?.getAttribute('onload')).toBeNull();
    expect(el?.querySelector('script')).toBeNull();
    expect(el?.querySelector('img')).toBeNull();
    expect(el?.querySelector('iframe')).toBeNull();

    const labelSpan = el?.querySelector('foreignObject span');
    expect(labelSpan?.textContent).toBe('História da IA');
    expect(labelSpan?.getAttribute('onclick')).toBeNull();

    const rect = el?.querySelector('rect');
    expect(rect?.getAttribute('onclick')).toBeNull();
    expect(rect?.getAttribute('style')).toBeNull();

    const useEl = el?.querySelector('use');
    expect(useEl?.getAttribute('href')).toBeNull();
    expect(el?.querySelector('text')?.textContent).toBe('Seguro');
  });

  it('neutraliza @import e url externas dentro de <style>', () => {
    const cssAttackSvg = `<svg xmlns="http://www.w3.org/2000/svg">
      <style>@import url('https://evil.example/a.css'); .x { fill: url(#grad1); }</style>
      <rect class="x" width="10" height="10" />
    </svg>`;

    const el = sanitizeSvgToElement(cssAttackSvg, document);
    const styleText = el?.querySelector('style')?.textContent ?? '';
    expect(styleText).not.toContain('@import');
    expect(styleText).not.toContain('https://evil.example');
    expect(styleText).toContain('url(#grad1)');
  });

  it('retorna null para entrada vazia ou não-SVG', () => {
    expect(sanitizeSvgToElement('', document)).toBeNull();
    expect(sanitizeSvgToElement('<div>não é svg</div>', document)).toBeNull();
  });
});
