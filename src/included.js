// The songs that come with the game. Each is only downloaded when it's picked.
import { findSongs } from './library.js';

// list: [{ name, artist, file }], from songs/list.json.
export function includedSongs(list, get = fetch) {
  return list.map(({ name, artist, file }) => {
    let opened = null;                                 // the song once downloaded, kept for playing it again
    const open = () => opened ??= (async () => {
      const r = await get(`./songs/${encodeURIComponent(file)}`);
      if (!r.ok) throw new Error(`it couldn't be downloaded (${r.status})`);
      const { songs } = await findSongs([new File([await r.arrayBuffer()], file)]);
      if (!songs.length) throw new Error("it couldn't be read");
      return songs[0];
    })().catch(e => { opened = null; throw e; });
    return { name, artist, included: true, loadChart: async () => (await open()).loadChart(), loadStems: async song => (await open()).loadStems(song) };
  });
}

export async function loadIncluded(get = fetch) {
  const r = await get('./songs/list.json');
  return r.ok ? includedSongs(await r.json(), get) : [];
}
