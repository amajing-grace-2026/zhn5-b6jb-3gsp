/* Penyimpanan draft di perangkat (IndexedDB): proyek + file media. */
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open('amajing-video', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('projects', { keyPath: 'id' });
      const m = d.createObjectStore('media', { keyPath: 'id' });
      m.createIndex('projectId', 'projectId');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then(v => { out = v; });
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const saveProject = p => tx('projects', 'readwrite', s => req(s.put(p)));
export const saveMedia = m => tx('media', 'readwrite', s => req(s.put(m)));
export const listProjects = async () => (await tx('projects', 'readonly', s => req(s.getAll()))).sort((a, b) => b.updated - a.updated);
export async function loadProject(id) {
  const p = await tx('projects', 'readonly', s => req(s.get(id)));
  const media = await tx('media', 'readonly', s => req(s.index('projectId').getAll(id)));
  return { p, media };
}
export async function deleteProject(id) {
  const media = await tx('media', 'readonly', s => req(s.index('projectId').getAllKeys(id)));
  await tx('media', 'readwrite', s => { media.forEach(k => s.delete(k)); });
  await tx('projects', 'readwrite', s => req(s.delete(id)));
}
export async function deleteMedia(id) { await tx('media', 'readwrite', s => req(s.delete(id))); }
export async function usage() {
  try { const e = await navigator.storage.estimate(); return e; } catch (e) { return null; }
}
export function persistStorage() { try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { } }
