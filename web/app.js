import { create, request } from './client.js';
import { decrypt, derive } from './crypto.js';
import { codes, names, preferred, translate } from './i18n.js';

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

const form = $('[data-form]');

const link = $('[data-link]');

const action = $('[data-action]');

const result = $('[data-result]');

const submit = $('[data-submit]');

const feedback = $('[data-feedback]');

function label(node, key) {
  node.dataset.t = key;
  node.textContent = t(key);
  node.hidden = !key;
}

function inform(key) {
  label(feedback, key);
}

function screen(title, intro = '', button = '') {
  label($('[data-title]'), title);
  label($('[data-intro]'), intro);
  label(action, button);
  action.disabled = false;
  result.hidden = title === 'compose';
  form.hidden = !result.hidden;
  link.hidden = title !== 'ready';
  inform('');
  $('main').hidden = false;
}

async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    inform('copied');
  } catch {
    inform('manual');
  }
}

function measure() {
  const size = new TextEncoder().encode(text.value).length;

  $('[data-size]').textContent = Math.ceil(size / 1024 * 100) / 100 + ' / 128 KiB';
  submit.disabled = size > 131072;
  inform(submit.disabled ? 'large' : '');
}

text.oninput = measure;

form.onsubmit = async event => {
  event.preventDefault();

  if (text.readOnly || submit.disabled || !text.value) {
    return;
  }
  text.readOnly = true;
  submit.disabled = true;
  ttl.disabled = true;
  inform('loading');

  try {
    const secret = await create(text.value, Number(ttl.value));

    text.value = '';
    link.value = location.origin + '/#' + secret;
    screen('ready', 'share', 'copyLink');
    action.onclick = () => copy(link.value);
    action.focus();
  } catch {
    inform('error');
  } finally {
    text.readOnly = false;
    ttl.disabled = false;
    submit.disabled = false;
  }
};

const output = $('[data-secret]');

const extend = $('[data-extend]');

function reveal(value) {
  screen('message', 'timer', 'copy');
  output.textContent = value;
  output.hidden = false;
  extend.hidden = false;
  let deadline = Date.now() + 60000;

  function hide() {
    clearInterval(interval);
    output.textContent = '';
    output.hidden = true;
    extend.hidden = true;
    action.onclick = null;
    extend.onclick = null;
    document.removeEventListener('visibilitychange', tick);
    window.removeEventListener('pagehide', hide);
    screen('hidden');
  }
  function tick() {
    const left = Math.ceil((deadline - Date.now()) / 1000);

    if (left <= 0) {
      return hide();
    }
    $('[data-intro]').textContent = t('timer') + ' ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  }
  const interval = setInterval(tick, 250);

  extend.onclick = () => {
    tick();

    if (!output.hidden) {
      deadline += 60000;
    }
    tick();
  };
  action.onclick = () => {
    tick();

    if (!output.hidden) {
      void copy(output.textContent);
    }
  };
  window.addEventListener('pagehide', hide);
  document.addEventListener('visibilitychange', tick);
  tick();
  output.focus();
}

function terminal(status) {
  if (status === 'expired') {
    return screen('expired', 'unread');
  }
  if (status === 'consumed' || status === 'not_found') {
    return screen(status);
  }
  screen('error');
}

async function receive(fragment) {
  history.replaceState(null, '', '/');

  if (!/^[a-zA-Z0-9+-]{24,}$/.test(fragment)) {
    return screen('not_found');
  }
  screen('loading');

  try {
    const { id, key } = await derive(fragment);
    const { status } = await request('status', { id });

    if (status !== 'available') {
      return terminal(status);
    }
    screen('available', 'warning', 'reveal');
    action.onclick = async() => {
      action.disabled = true;
      action.onclick = null;
      inform('loading');
      let envelope;

      try {
        envelope = await request('messages/consume', { id });
      } catch {
        return screen('error');
      }

      if (envelope.status !== 'delivered') {
        return terminal(envelope.status);
      }

      try {
        reveal(await decrypt(envelope, key));
      } catch {
        screen('damaged');
      }
    };
  } catch {
    screen('error');
  }
}

if (location.hash) {
  void receive(location.hash.slice(1));
} else {
  screen('compose', 'description');
}

window.addEventListener('hashchange', () => location.reload());

window.addEventListener('pageshow', event => {
  if (event.persisted) {
    location.reload();
  }
});
