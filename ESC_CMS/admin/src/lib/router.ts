import { useEffect, useState } from 'react';

// Hash-based routing (#/path) so the admin works on any host without rewrite rules.

let dirty = false;
let current = readHash();
let ignoreNext = false;

/** Mark the page as having unsaved changes; leaving will ask for confirmation. */
export function setDirty(v: boolean) {
  dirty = v;
}

function readHash() {
  return window.location.hash.replace(/^#/, '') || '/';
}

const LEAVE_MSG = 'You have unsaved changes. Leave without saving?';

window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = LEAVE_MSG;
  }
});

export function useRoute(): string {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    const onChange = () => {
      if (ignoreNext) {
        ignoreNext = false;
        return;
      }
      const next = readHash();
      if (dirty && next !== current && !window.confirm(LEAVE_MSG)) {
        ignoreNext = true;
        window.location.hash = current;
        return;
      }
      dirty = false;
      current = next;
      setRoute(next);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(path: string) {
  window.location.hash = path;
}

export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/');
  const a = path.split('?')[0].split('/');
  if (p.length !== a.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) out[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return out;
}
