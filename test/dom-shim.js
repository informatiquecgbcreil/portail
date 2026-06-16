// Mini-DOM en mémoire, juste assez complet pour exécuter et tester les
// moteurs d'activités (public/js/engines/*) hors navigateur, avec node:test.
// Ce n'est PAS un navigateur : on ne couvre que ce dont les moteurs ont besoin.

export function installDom() {
  const document = {
    createElement: (tag) => makeNode(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
    body: makeNode('body'),
    getElementById: () => makeNode('div'),
  };
  globalThis.document = document;
  globalThis.window = globalThis;
  globalThis.requestAnimationFrame = (fn) => fn();
  globalThis.matchMedia = () => ({ matches: false });
  return document;
}

function makeNode(tag) {
  const classSet = new Set();
  const node = {
    nodeType: 1,
    tagName: String(tag).toUpperCase(),
    childNodes: [],
    attributes: {},
    dataset: {},
    style: {},
    _listeners: {},
    disabled: false,
    value: '',
    focus() {},
    select() {},
    remove() {},
    setAttribute(name, val) { node.attributes[name] = val; if (name === 'value') node.value = val; },
    getAttribute(name) { return node.attributes[name]; },
    addEventListener(type, fn) { (node._listeners[type] ||= []).push(fn); },
    append(...kids) { for (const k of kids) if (k != null) node.childNodes.push(k); },
    appendChild(k) { node.childNodes.push(k); return k; },
    removeChild(k) {
      const i = node.childNodes.indexOf(k);
      if (i >= 0) node.childNodes.splice(i, 1);
      return k;
    },
    querySelector(sel) { return findAll(node, sel)[0] || null; },
    querySelectorAll(sel) { return findAll(node, sel); },
    classList: {
      add(...c) { c.forEach((x) => classSet.add(x)); },
      remove(...c) { c.forEach((x) => classSet.delete(x)); },
      contains(x) { return classSet.has(x); },
      toggle(x, force) {
        const on = force === undefined ? !classSet.has(x) : force;
        on ? classSet.add(x) : classSet.delete(x);
        return on;
      },
    },
  };
  Object.defineProperty(node, 'className', {
    get() { return [...classSet].join(' '); },
    set(v) { classSet.clear(); String(v).split(/\s+/).filter(Boolean).forEach((x) => classSet.add(x)); },
  });
  Object.defineProperty(node, 'firstChild', { get() { return node.childNodes[0] || null; } });
  Object.defineProperty(node, 'textContent', {
    get() { return node.childNodes.map(textOf).join(''); },
    set(v) { node.childNodes = [{ nodeType: 3, textContent: String(v) }]; },
  });
  Object.defineProperty(node, 'innerHTML', {
    get() { return ''; },
    set(v) { node.childNodes = [{ nodeType: 3, textContent: String(v) }]; },
  });
  return node;
}

function textOf(n) {
  if (!n) return '';
  if (n.nodeType === 3) return n.textContent || '';
  return (n.childNodes || []).map(textOf).join('');
}

function matches(node, sel) {
  if (sel.startsWith('.')) return node.classList?.contains(sel.slice(1));
  return node.tagName === sel.toUpperCase();
}

function findAll(root, sel) {
  const out = [];
  for (const child of root.childNodes || []) {
    if (child.nodeType !== 1) continue;
    if (matches(child, sel)) out.push(child);
    out.push(...findAll(child, sel));
  }
  return out;
}

// ---- Aides de simulation d'interactions ----

export function allElements(root) {
  const out = [];
  for (const child of root.childNodes || []) {
    if (child.nodeType !== 1) continue;
    out.push(child, ...allElements(child));
  }
  return out;
}

export function buttons(root) {
  return allElements(root).filter((n) => n.tagName === 'BUTTON' && !n.disabled);
}

export function inputs(root) {
  return allElements(root).filter((n) => n.tagName === 'INPUT' && !n.disabled);
}

export function findButton(root, re) {
  return buttons(root).find((b) => re.test(b.textContent));
}

export function click(node) {
  if (!node) throw new Error('click() : élément introuvable');
  (node._listeners.click || []).forEach((fn) => fn({ currentTarget: node, target: node }));
}
