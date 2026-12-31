import words from './locales.json' with { type: 'json' };

export const names = {
  en: 'English',
  ru: 'Русский',
  th: 'ไทย',
  hi: 'हिन्दी',
  vi: 'Tiếng Việt',
  'zh-Hans': '简体中文',
  ka: 'ქართული',
};

export const codes = Object.keys(names);

export function preferred(languages) {
  for (const candidate of languages) {
    const base = candidate.split('-')[0].toLowerCase();

    if (base === 'zh') {
      return 'zh-Hans';
    }
    if (codes.includes(base)) {
      return base;
    }
  }

  return 'en';
}

export function translate(code, key) {
  return words[key]?.[codes.indexOf(code)] ?? '';
}
