// Keep the tracker independent of the match so it stays connected during play.
(() => {
  const badge = document.querySelector('.online-count');
  if (!badge || !/^https?:$/.test(location.protocol) || window.claude?.use) {
    badge?.remove();
    return;
  }
  const total = document.getElementById('online-total');
  let connection, last;
  function show(n) {
    if (last === n) return;
    last = n;
    badge.classList.toggle('live', n !== null);
    total.textContent = n === null ? '–' : n.toLocaleString();
    badge.title = n === null ? 'Online count unavailable' :
      n + (n === 1 ? ' browser online' : ' browsers online') + ', including yours';
    badge.setAttribute('aria-label', badge.title);
  }
  window.addEventListener('pageshow', () => {
    connection = new AbortController();
    const { signal } = connection;
    let retry;
    const timeout = setTimeout(() => show(null), 10000);
    const report = n => {
      if (signal.aborted) return;
      clearTimeout(timeout);
      show(n);
    };
    function connect() {
      RiftNet.watchOnline(report, signal).catch(() => {
        if (signal.aborted) return;
        report(null);
        retry = setTimeout(connect, 30000);
      });
    }
    signal.addEventListener('abort', () => { clearTimeout(timeout); clearTimeout(retry); });
    connect();
  });
  window.addEventListener('pagehide', () => {
    connection?.abort();
    show(null);
  });
})();
