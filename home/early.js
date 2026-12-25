// Before anything is drawn: someone who has been here does not need the introduction, and the page keeps the one address that works offline.
try { if (localStorage.getItem('home:opened')) document.documentElement.classList.add('back') } catch { /* A private window. */ }
if (/\/$/.test(location.pathname)) try { history.replaceState(null, '', location.pathname + 'index.html' + location.search + location.hash) } catch { /* Opened as a file. */ }
