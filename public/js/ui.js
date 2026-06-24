// Petites aides DOM, sans dépendance.

// Crée un élément : el('button', { class:'btn', onclick }, ['Texte', childNode])
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(node.style, value);
    } else if (value === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, value);
    }
  }
  const kids = Array.isArray(children) ? children : [children];
  for (const child of kids) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export function mount(node) {
  const view = document.getElementById('view');
  clear(view);
  view.append(node);
  document.getElementById('main').focus();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

let toastTimer = null;
export function toast(message, ms = 2400) {
  const t = document.getElementById('toast');
  t.textContent = message;
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => { t.hidden = true; }, 250);
  }, ms);
}

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#4f46e5', '#16a34a', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];
  const box = el('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < 80; i++) {
    box.append(el('i', {
      style: {
        left: Math.random() * 100 + 'vw',
        background: colors[i % colors.length],
        animationDuration: 2 + Math.random() * 2 + 's',
        animationDelay: Math.random() * 0.6 + 's',
        transform: `rotate(${Math.random() * 360}deg)`,
      },
    }));
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 4500);
}

// Normalise une réponse texte (minuscules, sans accents ni ponctuation).
export function normalizeText(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
}

export function formatDuration(ms) {
  if (ms == null) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${String(s % 60).padStart(2, '0')} s`;
}

// --- Lecture vocale (synthèse du navigateur, sans dépendance) --------------

export function canSpeak() {
  return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speak(text) {
  if (!canSpeak()) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text || ''));
    u.lang = 'fr-FR';
    u.rate = 0.95;
    speechSynthesis.speak(u);
  } catch { /* ignore */ }
}

export function stopSpeaking() {
  if (canSpeak()) { try { speechSynthesis.cancel(); } catch { /* ignore */ } }
}

// Bouton « 🔊 Écouter / ⏹ Stop » qui lit le texte fourni (fonction ou chaîne).
export function listenButton(getText, attrs = {}) {
  if (!canSpeak()) return null;
  let playing = false;
  const btn = el('button', { class: 'btn ghost listen-btn', type: 'button', ...attrs }, '🔊 Écouter');
  btn.addEventListener('click', () => {
    if (playing) { stopSpeaking(); playing = false; btn.textContent = '🔊 Écouter'; return; }
    const text = typeof getText === 'function' ? getText() : getText;
    speak(text);
    playing = true;
    btn.textContent = '⏹ Arrêter';
    const poll = setInterval(() => {
      if (!speechSynthesis.speaking) { playing = false; btn.textContent = '🔊 Écouter'; clearInterval(poll); }
    }, 400);
  });
  return btn;
}
