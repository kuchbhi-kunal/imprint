// Shows a spinner on a button while `fn` runs, and stops double clicks.
export async function spin(btn, fn) {
  if (!btn || btn.classList.contains('loading')) return fn ? undefined : undefined;
  btn.classList.add('loading'); btn.setAttribute('aria-busy', 'true');
  if ('disabled' in btn) btn.disabled = true;
  try { return await fn(); }
  finally { btn.classList.remove('loading'); btn.removeAttribute('aria-busy'); if ('disabled' in btn) btn.disabled = false; }
}
