// Remembers added .sng files in this browser, so they are there next visit.
const request = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

async function store(mode, use) {
  const open = indexedDB.open('songs', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('sng');
  const db = await request(open);
  try {
    const tx = db.transaction('sng', mode);
    const done = new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); });
    const result = await request(use(tx.objectStore('sng')));
    await done;
    return result;
  } finally { db.close(); }
}

export const loadSaved = () => store('readonly', s => s.getAll());
export const saveSong = file => store('readwrite', s => s.put(file, file.name));
export const removeSaved = name => store('readwrite', s => s.delete(name));
export const clearSaved = () => store('readwrite', s => s.clear());
