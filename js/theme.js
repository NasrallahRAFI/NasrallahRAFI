const THEME_CONFIG = window.NR_THEME_CONFIG || {
    names: ['theme-glass', 'theme-deepsea'],
    defaultTheme: 'theme-glass',
    colors: { 'theme-glass': '#925C08', 'theme-deepsea': '#2dd4bf' }
};

function currentTheme() {
    return THEME_CONFIG.names.find(name => document.documentElement.classList.contains(name))
        || THEME_CONFIG.defaultTheme;
}

function syncTheme(theme) {
    const button = document.getElementById('theme-toggle-button');
    if (button) {
        const dark = theme === 'theme-deepsea';
        const french = document.documentElement.lang.startsWith('fr');
        button.setAttribute('aria-checked', String(dark));
        button.title = french
            ? (dark ? 'Passer au mode clair' : 'Passer au mode sombre')
            : (dark ? 'Switch to light mode' : 'Switch to dark mode');
    }

    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'theme-color';
        document.head.appendChild(meta);
    }
    meta.content = THEME_CONFIG.colors[theme];
}

function toggleTheme() {
    const names = THEME_CONFIG.names;
    const theme = names[(names.indexOf(currentTheme()) + 1) % names.length];
    document.documentElement.classList.remove(...names);
    document.documentElement.classList.add(theme);
    syncTheme(theme);
    try {
        localStorage.setItem('portfolio-theme', theme);
    } catch {
        // The switch remains usable when the browser disables site storage.
    }
    document.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }));
}

document.addEventListener('DOMContentLoaded', () => {
    // theme-init applies the saved choice before first paint.
    const theme = currentTheme();
    document.documentElement.classList.add(theme);
    syncTheme(theme);
});
