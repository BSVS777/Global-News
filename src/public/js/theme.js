/*
 * Light/dark theme switch. Plain script, no framework.
 *
 * The choice lives in localStorage under "gn-theme" ("light" | "dark"); without a stored value the
 * operating system preference (prefers-color-scheme) decides. The same lookup runs inline in <head>
 * (partials/header.ejs) before first paint to avoid a flash; this file keeps the toggle in sync.
 * data-theme drives theme.css; data-bs-theme keeps Bootstrap's own dark rules consistent.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'gn-theme';
  var root = document.documentElement;

  function readStored() {
    try {
      var value = localStorage.getItem(STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch (error) {
      return null;
    }
  }

  function persist(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      /* Storage can be blocked (private mode, site data cleared): the choice then lasts for this page only. */
    }
  }

  function systemTheme() {
    var query = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    return query && query.matches ? 'dark' : 'light';
  }

  function apply(theme, button) {
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-bs-theme', theme);
    if (button) {
      var dark = theme === 'dark';
      button.setAttribute('aria-pressed', dark ? 'true' : 'false');
      button.setAttribute('aria-label', dark ? 'Activar modo claro' : 'Activar modo oscuro');
    }
  }

  function init() {
    var button = document.getElementById('theme-toggle');
    apply(readStored() || systemTheme(), button);
    if (!button) return;
    button.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      apply(next, button);
      persist(next);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
