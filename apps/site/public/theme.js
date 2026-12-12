// The site's one script, loaded as a file so the Content-Security-Policy in public/_headers can
// stay at script-src 'self'. It runs in <head>, blocking, as an inline script did.
// Theme before first paint, so a saved choice never flashes the other one. Without this
// script the page follows prefers-color-scheme and the switch stays hidden.
(() => {
  const root = document.documentElement;
  const themes = ['system', 'light', 'dark'];
  let theme = 'system';
  try {
    theme = localStorage.getItem('lelap-theme') || 'system';
  } catch {
    // Storage blocked: follow the system.
  }
  if (!themes.includes(theme)) theme = 'system';
  const apply = () => {
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      const scheme = meta.dataset.scheme;
      meta.media =
        theme === 'system'
          ? `(prefers-color-scheme: ${scheme})`
          : scheme === theme
            ? 'all'
            : 'not all';
    }
  };
  apply();
  // Shows the switch from the first paint (see .theme-switch), so the header never shifts.
  root.dataset.js = '';
  addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('[data-theme-switch]');
    if (!button) return;
    const label = button.querySelector('[data-theme-label]');
    const tip = button.querySelector('[data-theme-tip]');
    const status = document.querySelector('[data-theme-status]');
    const show = () => {
      label.textContent = tip.textContent = button.dataset[theme];
    };
    show();
    button.hidden = false;
    // Another tab changed the theme: follow it, quietly.
    addEventListener('storage', (e) => {
      if (e.key !== 'lelap-theme' && e.key !== null) return;
      theme = themes.includes(e.newValue) ? e.newValue : 'system';
      apply();
      show();
    });
    button.addEventListener('click', () => {
      // The first click always changes what you see: system, its opposite, then its own.
      const order = matchMedia('(prefers-color-scheme: dark)').matches
        ? ['system', 'light', 'dark']
        : ['system', 'dark', 'light'];
      theme = order[(order.indexOf(theme) + 1) % order.length];
      try {
        if (theme === 'system') localStorage.removeItem('lelap-theme');
        else localStorage.setItem('lelap-theme', theme);
      } catch {
        // Storage blocked: the choice holds for this page only.
      }
      apply();
      show();
      // A focused button whose name changes is not always read out; the live region is.
      status.textContent = button.dataset[theme];
    });
  });
})();
// Scroll reveals, progressive: without this script nothing is hidden.
(() => {
  if (!('IntersectionObserver' in window)) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.documentElement.classList.add('motion');
  addEventListener('DOMContentLoaded', () => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          io.unobserve(target);
          // Drop the reveal styles once shown so hover transitions lose the stagger delay.
          const done = (e) => {
            if (e.target !== target) return;
            target.removeEventListener('transitionend', done);
            target.removeAttribute('data-reveal');
          };
          target.addEventListener('transitionend', done);
          target.classList.add('in');
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
  });
})();
