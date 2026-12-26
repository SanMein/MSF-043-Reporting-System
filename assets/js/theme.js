import { STORAGE_PREFIX } from '../data/project.js';
import { DEFAULT_THEME, getThemeProfile, normalizeTheme, THEME_PROFILES } from '../data/themes.js';

const FAMILY_KEY = `${STORAGE_PREFIX}.theme-family.v1`;
const MODE_KEY = `${STORAGE_PREFIX}.theme-mode.v1`;

function readStored(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Выбранная тема продолжит работать до перезагрузки страницы.
  }
}

export class ThemeController {
  constructor({ onChange = () => {} } = {}) {
    this.onChange = onChange;
    this.current = { ...DEFAULT_THEME };
  }

  init() {
    this.current = normalizeTheme(readStored(FAMILY_KEY), readStored(MODE_KEY));
    this.familySelect = document.getElementById('theme-family');
    this.modeToggle = document.getElementById('theme-toggle');
    this.manifestLink = document.querySelector('link[rel="manifest"]');
    this.themeColor = document.querySelector('meta[name="theme-color"]');

    if (this.familySelect) {
      this.familySelect.addEventListener('change', (event) => this.setFamily(event.target.value));
    }
    if (this.modeToggle) {
      this.modeToggle.addEventListener('click', () => this.toggleMode());
    }
    this.apply();
    return this;
  }

  setFamily(family) {
    this.current = normalizeTheme(family, this.current.mode);
    this.apply();
  }

  setMode(mode) {
    this.current = normalizeTheme(this.current.family, mode);
    this.apply();
  }

  toggleMode() {
    this.setMode(this.current.mode === 'dark' ? 'light' : 'dark');
  }

  apply() {
    const { family, mode } = this.current;
    const profile = getThemeProfile(family);
    const colors = profile.modes[mode];
    const root = document.documentElement;
    root.dataset.themeFamily = family;
    root.dataset.theme = mode;

    if (this.familySelect) this.familySelect.value = family;
    if (this.modeToggle) {
      const modeName = mode === 'dark' ? 'Тёмная тема' : 'Светлая тема';
      this.modeToggle.textContent = modeName;
      this.modeToggle.setAttribute('aria-pressed', String(mode === 'dark'));
      this.modeToggle.setAttribute('aria-label', `${modeName}. Нажмите, чтобы переключить оформление.`);
      this.modeToggle.title = mode === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему';
    }
    if (this.themeColor) this.themeColor.content = colors.canvas;
    if (this.manifestLink) this.manifestLink.href = `./theme-${family}-${mode}.webmanifest`;

    writeStored(FAMILY_KEY, family);
    writeStored(MODE_KEY, mode);
    document.dispatchEvent(new CustomEvent('msf:themechange', { detail: { ...this.current } }));
    this.onChange({ ...this.current, profile, colors });
  }
}

export { THEME_PROFILES };
