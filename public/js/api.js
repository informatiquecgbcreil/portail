// Client de l'API du portail.

async function request(method, path, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(path, opts);
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    const message = (isJson && data && data.error) || `Erreur ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getCatalog: () => request('GET', '/api/catalog'),
  getActivity: (slug) => request('GET', `/api/activities/${encodeURIComponent(slug)}`),
  getLesson: (slug) => request('GET', `/api/lessons/${encodeURIComponent(slug)}`),
  getParcours: (slug) => request('GET', `/api/parcours/${encodeURIComponent(slug)}`),
  getGlossary: () => request('GET', '/api/glossary'),
  getSettings: () => request('GET', '/api/settings'),
  createLearner: (theme) => request('POST', '/api/learners', { theme }),
  resumeLearner: (code) => request('GET', `/api/learners/${encodeURIComponent(code)}`),
  sendEvent: (payload) => request('POST', '/api/events', payload),
  sendAttempt: (payload) => request('POST', '/api/attempts', payload),
};
