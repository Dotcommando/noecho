const $ = selector => document.querySelector(selector);

const read = name => document.cookie.split('; ').find(item => item.startsWith(name + '='))?.split('=')[1];

const save = (name, value) => {
  document.cookie = name + '=' + value + '; Max-Age=31536000; Path=/; Secure; SameSite=Strict';
};

const theme = $('[data-theme]');

const scheme = matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const mode = theme.value === 'auto' ? (scheme.matches ? 'dark' : 'light') : theme.value;

  document.documentElement.dataset.mode = mode;
}

theme.value = ['light', 'dark'].includes(read('theme')) ? read('theme') : 'auto';

theme.onchange = () => {
  save('theme', theme.value);
  applyTheme();
};

scheme.addEventListener('change', applyTheme);

applyTheme();

$('.notice').hidden = read('cookie_notice') === '1';

$('.dismiss').onclick = () => {
  save('cookie_notice', '1');
  $('.notice').hidden = true;
};

import { codes, names, preferred, translate } from './i18n.js';

const language = $('[data-language]');

const ttl = $('[data-ttl]');

const text = $('[data-text]');

const times = [300, 1800, 3600, 86400, 259200, 604800, 1209600, 2592000];

for (const code of codes) {
  language.add(new Option(names[code], code));
}

language.value = codes.includes(read('language')) ? read('language') : 'auto';

const t = key => translate(document.documentElement.lang, key);

function locale() {
  const code = language.value === 'auto' ? preferred(navigator.languages) : language.value;

  document.documentElement.lang = code;
  $('[data-code]').textContent = code.split('-')[0].toUpperCase();

  for (const node of document.querySelectorAll('[data-t]')) {
    node.textContent = t(node.dataset.t);
  }
  text.placeholder = t('hint');
  const selected = ttl.value || '259200';

  ttl.replaceChildren();

  for (const seconds of times) {
    const divisor = seconds === 1209600 ? 604800 : seconds > 86400 ? 86400 : seconds >= 3600 ? 3600 : 60;
    const unit = ({ 60: 'minute', 3600: 'hour', 86400: 'day', 604800: 'week' })[divisor];
    const label = new Intl.NumberFormat(code, { style: 'unit', unit, unitDisplay: 'long' }).format(seconds / divisor);

    ttl.add(new Option(label, String(seconds)));
  }
  ttl.value = selected;
}

language.onchange = () => {
  save('language', language.value);
  locale();
};

window.addEventListener('languagechange', locale);

locale();
