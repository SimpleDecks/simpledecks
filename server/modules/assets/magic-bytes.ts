export type AllowedAssetMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/svg+xml';

export type MagicByteValidationResult =
  | { readonly ok: true; readonly mime: AllowedAssetMime; readonly extension: string }
  | { readonly ok: false; readonly reason: string };

export const MAX_ASSET_BYTES = 5 * 1024 * 1024; // 5 MB (Spec 05 §2.4)

function startsWithBytes(data: Uint8Array, prefix: readonly number[]): boolean {
  if (data.length < prefix.length) {
    return false;
  }
  for (let i = 0; i < prefix.length; i += 1) {
    if (data[i] !== prefix[i]) {
      return false;
    }
  }
  return true;
}

function isSafeSvgPayload(data: Uint8Array): boolean {
  // Rejeita bytes nulos (binários disfarçados)
  for (let i = 0; i < Math.min(data.length, 4096); i += 1) {
    if (data[i] === 0x00) {
      return false;
    }
  }
  const text = Buffer.from(data).toString('utf8').trim();
  if (!/^<(?:svg|\?xml\b[\s\S]*?<svg)\b/i.test(text)) {
    return false;
  }
  const forbidden = [
    /<script\b/i,
    /<foreignObject\b/i,
    /<iframe\b/i,
    /\bon[a-z]+\s*=/i,
    /javascript\s*:/i,
    /vbscript\s*:/i,
  ];
  return !forbidden.some((re) => re.test(text));
}

export function validateAssetMagicBytes(
  data: Uint8Array,
  maxBytes = MAX_ASSET_BYTES,
): MagicByteValidationResult {
  if (data.byteLength === 0) {
    return { ok: false, reason: 'Arquivo vazio.' };
  }
  if (data.byteLength > maxBytes) {
    return {
      ok: false,
      reason: `Arquivo excede o limite de ${maxBytes} bytes.`,
    };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ok: true, mime: 'image/png', extension: '.png' };
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(data, [0xff, 0xd8, 0xff])) {
    return { ok: true, mime: 'image/jpeg', extension: '.jpg' };
  }

  // WebP: RIFF....WEBP
  if (
    data.length >= 12 &&
    startsWithBytes(data, [0x52, 0x49, 0x46, 0x46]) &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  ) {
    return { ok: true, mime: 'image/webp', extension: '.webp' };
  }

  // SVG sanitizado
  if (isSafeSvgPayload(data)) {
    return { ok: true, mime: 'image/svg+xml', extension: '.svg' };
  }

  return {
    ok: false,
    reason: 'Formato não permitido ou assinatura binária (magic bytes) inválida.',
  };
}
