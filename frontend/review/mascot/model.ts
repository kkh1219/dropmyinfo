const gecko = new URLSearchParams(location.search).get('asset') === 'gecko';
document.documentElement.dataset.asset = gecko ? 'gecko' : 'legacy';
if (gecko) await import('./gecko');
else await import('./legacy-model');
export {};
