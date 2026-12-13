import { describe, expect, it } from 'vitest';
import { getMessages, MESSAGES_BY_LOCALE } from './messages.js';

describe('Internacionalização PT/EN (Spec 04 §3)', () => {
  it('mantém paridade total de chaves entre PT e EN sem textos vazios', () => {
    const ptKeys = Object.keys(MESSAGES_BY_LOCALE.pt).sort();
    const enKeys = Object.keys(MESSAGES_BY_LOCALE.en).sort();

    expect(ptKeys).toEqual(enKeys);
    for (const key of ptKeys) {
      expect(getMessages('pt')[key as keyof typeof MESSAGES_BY_LOCALE.pt].trim().length).toBeGreaterThan(0);
      expect(getMessages('en')[key as keyof typeof MESSAGES_BY_LOCALE.en].trim().length).toBeGreaterThan(0);
    }
  });
});
