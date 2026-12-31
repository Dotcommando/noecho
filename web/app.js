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
