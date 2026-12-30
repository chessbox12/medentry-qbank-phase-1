export const themeKey = 'medentry.ui.theme';

export function restoreTheme() {
  try {
    document.documentElement.dataset.theme = localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light';
  } catch { /* A storage restriction should not reset this tab's choice. */ }
}
