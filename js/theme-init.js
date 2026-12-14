(function () {
    'use strict';

    var config = window.NR_THEME_CONFIG;
    if (!config) return;
    var saved;
    try {
        saved = localStorage.getItem('portfolio-theme');
    } catch {
        // Use the default when site storage is disabled.
    }
    var theme = config.names.indexOf(saved) !== -1 ? saved : config.defaultTheme;
    document.documentElement.classList.add(theme);
}());
