import type { DeckMeta, LsdLayout } from '../domain/index.js';
import { matchingLayoutCard } from '../domain/layout-catalog.js';
import type { Locale } from '../i18n/messages.js';
import { renderLayoutPreviewToElement } from '../render/slide-renderer.js';

export function createLayoutPicker(
  id: string, labelText: string, selected: string, locale: Locale,
  sources: Readonly<Record<string, string>>, layouts: Readonly<Record<string, LsdLayout>>,
  meta: DeckMeta,
): { field: HTMLElement; select: HTMLSelectElement } {
  const field = document.createElement('div');
  field.className = 'sd-field';
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = labelText;
  const select = document.createElement('select');
  select.id = id;
  select.className = 'sd-select';
  for (const [name, source] of Object.entries(sources)) {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = matchingLayoutCard(name, source)?.name[locale] ?? name;
    select.append(option);
  }

  if (Object.hasOwn(sources, selected)) select.value = selected;

  const preview = document.createElement('div');
  preview.className = 'sd-picker-preview';
  const description = document.createElement('p');
  description.id = id + '-guide';
  description.setAttribute('aria-live', 'polite');
  select.setAttribute('aria-describedby', description.id);
  const example = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = locale === 'pt' ? 'Exemplo Markdown' : 'Markdown example';
  const code = document.createElement('pre');
  example.append(summary, code);

  function refresh(): void {
    const name = select.value;
    const card = matchingLayoutCard(name, sources[name]);
    const layout = layouts[name];
    description.textContent = card ? card.guidance[locale] : name;
    example.hidden = !card;
    code.textContent = card?.example.replace('{title}', card.name[locale]) ?? '';
    preview.replaceChildren();
    if (layout) {
      const canvas = renderLayoutPreviewToElement(layout, { ...meta, aspectRatio: '16:9' });
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      preview.append(canvas);
    }
  }

  refresh();
  select.addEventListener('change', refresh);
  field.append(label, select, preview, description, example);
  return { field, select };
}
