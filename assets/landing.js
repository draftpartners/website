(() => {
  const bar = document.querySelector('[data-topbar]');
  const hero = document.querySelector('.hero');
  if (bar && hero) {
    const sync = () => bar.classList.toggle('is-solid', hero.getBoundingClientRect().bottom < 72);
    addEventListener('scroll', sync, { passive: true });
    sync();
  }

  // Only the first hero image is in the markup; the others load after the page is up.
  const load = (img) => { if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; } };
  const loadHero = () => setTimeout(() => document.querySelectorAll('[data-hero] img[data-src]').forEach(load), 600);
  if (document.readyState === 'complete') loadHero(); else addEventListener('load', loadHero);
  const closingMedia = document.querySelector('[data-closing]');
  if (closingMedia) {
    new IntersectionObserver((entries, ob) => {
      if (entries.some((e) => e.isIntersecting)) { closingMedia.querySelectorAll('img[data-src]').forEach(load); ob.disconnect(); }
    }, { rootMargin: '600px 0px' }).observe(closingMedia);
  }

  // Image n belongs to word n: they always change together.
  const imgs = [...document.querySelectorAll('[data-hero] img')];
  const words = [...document.querySelectorAll('[data-words] span')];
  if (imgs.length > 1 && imgs.length === words.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let i = 0;
    setInterval(() => {
      imgs[i].classList.remove('is-on');
      words[i].classList.remove('is-on');
      i = (i + 1) % imgs.length;
      imgs[i].classList.add('is-on');
      words[i].classList.add('is-on');
    }, 4000);
  }

  const closing = [...document.querySelectorAll('[data-closing] img')];
  if (closing.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let c = 0;
    setInterval(() => {
      closing[c].classList.remove('is-on');
      c = (c + 1) % closing.length;
      closing[c].classList.add('is-on');
    }, 5000);
  }

  const time = document.querySelector('[data-time]');
  if (time) {
    const fmt = new Intl.DateTimeFormat(document.documentElement.lang === 'de' ? 'de-AT' : 'en-GB', { timeZone: 'Europe/Vienna', hour: '2-digit', minute: '2-digit' });
    const tick = () => { time.textContent = fmt.format(new Date()); };
    tick();
    setInterval(tick, 30000);
  }
})();
