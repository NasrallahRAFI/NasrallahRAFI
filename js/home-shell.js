document.addEventListener('DOMContentLoaded', () => {
    const navLinks = [...document.querySelectorAll('header nav a[href^="#"]')];
    const sections = navLinks
        .map(link => document.querySelector(link.getAttribute('href')))
        .filter(Boolean);
    const setCurrentSection = id => navLinks.forEach(link => {
        if (link.getAttribute('href') === `#${id}`) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
    });
    let navFrame = null;
    const updateCurrentSection = () => {
        navFrame = null;
        const marker = window.scrollY + window.innerHeight * 0.35;
        const current = sections.reduce((active, section) => section.offsetTop <= marker ? section : active, null);
        setCurrentSection(current?.id);
    };
    const requestNavUpdate = () => {
        if (navFrame) return;
        navFrame = requestAnimationFrame(updateCurrentSection);
    };
    updateCurrentSection();
    window.addEventListener('scroll', requestNavUpdate, { passive: true });
    window.addEventListener('resize', requestNavUpdate);
});
