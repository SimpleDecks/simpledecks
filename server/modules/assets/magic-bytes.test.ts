import { describe, expect, it } from 'vitest';
import { validateAssetMagicBytes } from './magic-bytes.js';

describe('Validação de assets por Magic Bytes (Spec 05 §2.4)', () => {
  it('aceita assinaturas válidas de PNG, JPEG, WebP e SVG limpo', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><rect /></svg>');

    expect(validateAssetMagicBytes(png)).toEqual({
      ok: true,
      mime: 'image/png',
      extension: '.png',
    });
    expect(validateAssetMagicBytes(jpg)).toEqual({
      ok: true,
      mime: 'image/jpeg',
      extension: '.jpg',
    });
    expect(validateAssetMagicBytes(webp)).toEqual({
      ok: true,
      mime: 'image/webp',
      extension: '.webp',
    });
    expect(validateAssetMagicBytes(svg)).toEqual({
      ok: true,
      mime: 'image/svg+xml',
      extension: '.svg',
    });
  });

  it('rejeita arquivo HTML/executável renomeado para .png e SVG com XSS', () => {
    const htmlDisguised = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
    const exeDisguised = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
    const xssSvg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>x()</script></svg>',
    );

    expect(validateAssetMagicBytes(htmlDisguised).ok).toBe(false);
    expect(validateAssetMagicBytes(exeDisguised).ok).toBe(false);
    expect(validateAssetMagicBytes(xssSvg).ok).toBe(false);
    expect(validateAssetMagicBytes(new Uint8Array()).ok).toBe(false);
    expect(validateAssetMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 2).ok).toBe(false);
  });
});
