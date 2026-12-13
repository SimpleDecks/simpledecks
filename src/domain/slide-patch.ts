/**
 * Substitui o corpo de um slide específico em um documento .mdx v2,
 * preservando o frontmatter YAML e ignorando separadores `---` dentro de cercas de código.
 *
 * Módulo 100% puro (sem DOM, rede ou filesystem) compartilhado entre frontend e backend.
 */
export function applySlideUpdate(
  currentMdx: string,
  targetSlideIndex: number,
  replacementSlideBody: string,
): string {
  const lines = currentMdx.replace(/\r\n/g, '\n').split('\n');

  let bodyStart = 0;
  if (lines.length >= 3 && (lines[0] ?? '').trim() === '---') {
    for (let i = 1; i < lines.length; i += 1) {
      if ((lines[i] ?? '').trim() === '---') {
        bodyStart = i + 1;
        break;
      }
    }
  }

  const frontmatter = bodyStart > 0 ? `${lines.slice(0, bodyStart).join('\n')}\n\n` : '';
  const bodyLines = lines.slice(bodyStart);

  const slides: string[][] = [];
  let current: string[] = [];
  let fenceChar: string | null = null;
  let fenceLen = 0;

  for (const line of bodyLines) {
    const trimmed = line.trim();
    if (fenceChar !== null) {
      current.push(line);
      if (trimmed.length >= fenceLen && [...trimmed].every((ch) => ch === fenceChar)) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? '```';
      fenceChar = marker[0] ?? '`';
      fenceLen = marker.length;
      current.push(line);
      continue;
    }
    if (trimmed === '---') {
      slides.push(current);
      current = [];
      continue;
    }
    current.push(line);
  }
  slides.push(current);

  const nonEmptySlides = slides.filter((s) => s.some((l) => l.trim().length > 0));
  if (nonEmptySlides.length === 0) {
    return `${frontmatter}${replacementSlideBody.trim()}\n`;
  }

  const idx = Math.max(0, Math.min(nonEmptySlides.length - 1, targetSlideIndex));
  const updatedSlides = nonEmptySlides.map((s, i) =>
    i === idx ? replacementSlideBody.trim() : s.join('\n').trim(),
  );

  return `${frontmatter}${updatedSlides.join('\n\n---\n\n')}\n`;
}
