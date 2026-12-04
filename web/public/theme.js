try {
  var s = JSON.parse(localStorage.getItem('pow-ui') || '{}');
  var t = (s.state && s.state.theme) || 'system';
  var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (dark) document.documentElement.classList.add('dark');
} catch (e) {}
