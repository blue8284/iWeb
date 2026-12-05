(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    root.CvController = api;
    if (typeof document !== 'undefined') {
      document.addEventListener('DOMContentLoaded', function () {
        var storage = null;
        try {
          storage = root.localStorage;
        } catch (err) {
          storage = null;
        }
        api.initCvPage(root, document, storage, root.navigator);
      });
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var THEME_KEY = 'cv_theme';
  var PORTFOLIO_URL = 'https://portfolio.xuandai.space/';

  function resolveInitialTheme(storage) {
    if (!storage) return 'light';
    try {
      var saved = storage.getItem(THEME_KEY);
      return saved === 'dark' ? 'dark' : 'light';
    } catch (err) {
      return 'light';
    }
  }

  function applyTheme(doc, theme) {
    var normalized = theme === 'dark' ? 'dark' : 'light';
    doc.documentElement.setAttribute('data-theme', normalized);
    var toggleBtn = doc.getElementById('theme-toggle');
    if (!toggleBtn) return;

    toggleBtn.setAttribute('aria-pressed', normalized === 'dark' ? 'true' : 'false');
    var label = toggleBtn.querySelector('.theme-label');
    var icon = toggleBtn.querySelector('.theme-icon');
    if (label) {
      label.textContent = normalized === 'dark' ? 'Light Mode' : 'Dark Mode';
    }
    if (icon) {
      icon.textContent = normalized === 'dark' ? '☀' : '☾';
    }
  }

  function toggleTheme(doc, storage) {
    var current = doc.documentElement.getAttribute('data-theme');
    var next = current === 'dark' ? 'light' : 'dark';
    applyTheme(doc, next);
    if (storage) {
      try {
        storage.setItem(THEME_KEY, next);
      } catch (err) {
        // Ignore storage quota / privacy mode errors
      }
    }
    return next;
  }

  async function copyPortfolioUrl(nav, btn) {
    if (!nav || !nav.clipboard || typeof nav.clipboard.writeText !== 'function') {
      return false;
    }
    try {
      await nav.clipboard.writeText(PORTFOLIO_URL);
      if (btn) {
        btn.textContent = 'Copied!';
        if (typeof setTimeout === 'function') {
          setTimeout(function () {
            btn.textContent = 'Copy Link';
          }, 1800);
        }
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  function initCvPage(win, doc, storage, nav) {
    applyTheme(doc, resolveInitialTheme(storage));

    var themeBtn = doc.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        toggleTheme(doc, storage);
      });
    }

    var copyBtn = doc.getElementById('copy-url-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        copyPortfolioUrl(nav, copyBtn);
      });
    }

    var printBtn = doc.getElementById('print-pdf-btn');
    if (printBtn && win && typeof win.print === 'function') {
      printBtn.addEventListener('click', function () {
        win.print();
      });
    }
  }

  return {
    resolveInitialTheme: resolveInitialTheme,
    applyTheme: applyTheme,
    toggleTheme: toggleTheme,
    copyPortfolioUrl: copyPortfolioUrl,
    initCvPage: initCvPage,
  };
});
