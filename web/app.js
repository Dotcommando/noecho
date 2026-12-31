import { create, request } from './client.js';
import { decrypt, derive } from './crypto.js';
import { preferred, translate } from './i18n.js';

const $ = selector => document.querySelector(selector);

const read = name => document.cookie.split('; ').find(item => item.startsWith(name + '='))?.split('=')[1];

const save = (name, value) => {
  document.cookie = name + '=' + value + '; Max-Age=31536000; Path=/; Secure; SameSite=Strict';
};

function setupPicker(trigger, name, apply) {
  const picker = trigger.closest('.picker');
  const options = document.getElementById(trigger.getAttribute('aria-controls'));
  const choices = [...options.querySelectorAll('[data-choice]')];
  const saved = read(name);
  let preference = choices.some(choice => choice.dataset.choice === saved) ? saved : 'auto';

  function update() {
    for (const choice of choices) {
      choice.setAttribute('aria-pressed', String(choice.dataset.choice === preference));
    }
    const current = apply(preference);
    const selected = choices.find(choice => choice.dataset.choice === current);

    trigger.querySelector('use').setAttribute('href', '#' + selected.querySelector('svg').id);
  }

  function toggle(open) {
    options.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));

    if (open) {
      options.querySelector('[aria-pressed=true]').focus();
    }
  }

  trigger.onclick = () => toggle(options.hidden);

  for (const choice of choices) {
    choice.onclick = () => {
      preference = choice.dataset.choice;
      save(name, preference);
      update();
      toggle(false);
      trigger.focus();
    };
  }

  picker.addEventListener('keydown', event => {
    const index = choices.indexOf(event.target);
    const count = choices.length;
    const keys = {
      ArrowDown: (index + 1) % count,
      ArrowUp: (index + count - 1) % count,
      Home: 0,
      End: count - 1,
    };

    if (event.key === 'Escape' && !options.hidden) {
      toggle(false);
      trigger.focus();
    } else if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();

      if (options.hidden) {
        toggle(true);
      } else {
        choices[keys[event.key]].focus();
      }
    }
  });

  function closeOutside(event) {
    if (!options.hidden && !picker.contains(event.target)) {
      toggle(false);
    }
  }

  document.addEventListener('pointerdown', closeOutside);

  document.addEventListener('focusin', closeOutside);

  update();

  return update;
}

const scheme = matchMedia('(prefers-color-scheme: dark)');

const updateTheme = setupPicker($('[data-theme]'), 'theme', preference => {
  const mode = preference === 'auto' ? (scheme.matches ? 'dark' : 'light') : preference;

  document.documentElement.dataset.mode = mode;
  $('[data-mode-name]').dataset.t = preference;
  $('[data-mode-name]').textContent = translate(document.documentElement.lang, preference);

  return preference;
});

scheme.addEventListener('change', updateTheme);

$('.notice').hidden = read('cookie_notice') === '1';

$('.dismiss').onclick = () => {
  save('cookie_notice', '1');
  $('.notice').hidden = true;
};

const ttl = $('[data-ttl]');

const text = $('[data-text]');

const times = [300, 1800, 3600, 86400, 259200, 604800, 1209600, 2592000];

const t = key => translate(document.documentElement.lang, key);

function locale(preference) {
  const code = preference === 'auto' ? preferred(navigator.languages) : preference;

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

  return code;
}

const updateLanguage = setupPicker($('[data-language]'), 'language', locale);

window.addEventListener('languagechange', updateLanguage);

const form = $('[data-form]');

const link = $('[data-link]');

const copyButton = $('[data-copy]');

const output = $('[data-secret]');

const toast = $('[data-toast]');

let toastTimer;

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
  output.hidden = title !== 'message';
  $('[data-field]').hidden = link.hidden && output.hidden;
  label(copyButton.querySelector('[data-t]'), link.hidden ? 'copy' : 'copyLink');
  inform('');
  $('main').hidden = false;
}

async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    inform('');
    clearTimeout(toastTimer);
    label(toast, 'copied');
    toastTimer = setTimeout(() => label(toast, ''), 3000);
  } catch {
    clearTimeout(toastTimer);
    label(toast, '');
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
    screen('ready', 'share');
    copyButton.onclick = () => copy(link.value);
    copyButton.focus();
  } catch {
    inform('error');
  } finally {
    text.readOnly = false;
    ttl.disabled = false;
    submit.disabled = false;
  }
};

function reveal(value) {
  screen('message');
  output.textContent = value;
  copyButton.onclick = () => copy(output.textContent);
  window.addEventListener('pagehide', () => {
    output.textContent = '';
    copyButton.onclick = null;
  }, { once: true });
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
