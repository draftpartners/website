(() => {
  const de = document.documentElement.lang === 'de';
  try { localStorage.setItem('dp_lang', de ? 'de' : 'en'); } catch {}
  const bar = document.querySelector('.topbar');
  const btn = bar && bar.querySelector('[data-menu]');
  if (!btn) return;
  const set = (open) => {
    bar.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = open ? (de ? 'Schließen' : 'Close') : (de ? 'Menü' : 'Menu');
  };
  btn.addEventListener('click', () => set(!bar.classList.contains('is-open')));
  bar.querySelectorAll('nav a').forEach((a) => a.addEventListener('click', () => set(false)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  matchMedia('(min-width: 641px)').addEventListener('change', (e) => { if (e.matches) set(false); });
})();
