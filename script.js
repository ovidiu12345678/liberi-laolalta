'use strict';
const shareButton = document.querySelector('#share');
const shareStatus = document.querySelector('#share-status');
shareButton.addEventListener('click', async () => {
  const url = new URL(location.href);
  url.hash = '';
  shareStatus.textContent = '';
  const shareData = {title: 'Liberi laolaltă', text: 'Împreună, liberi și în siguranță.', url: url.href};
  if (typeof navigator.share === 'function') {
    try { await navigator.share(shareData); shareStatus.textContent = 'Mulțumim că dai ideea mai departe!'; return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  try {
    if (!navigator.clipboard) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(url.href);
    shareStatus.textContent = 'Link copiat. Îl poți trimite cui dorești.';
  } catch {
    shareStatus.textContent = 'Poți copia adresa paginii din bara browserului: ' + url.href;
  }
});
