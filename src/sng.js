// Opens .sng files: a whole Clone Hero song packed into one file.
// Returns { ini, files } where files maps names to { name, arrayBuffer() }.
// Only the header is read up front, so listing many songs stays quick.
const MAX_HEADER = 16 * 1024 * 1024;

export async function openSng(blob) {
  const read = async (from, size) => {
    if (!(size >= 0 && from + size <= blob.size)) throw new Error('This .sng file is damaged or incomplete');
    return new DataView(await blob.slice(from, from + size).arrayBuffer());
  };
  const section = async at => {
    const size = Number((await read(at, 8)).getBigUint64(0, true));
    if (size > MAX_HEADER) throw new Error('This .sng file is damaged or incomplete');
    return { view: await read(at + 8, size), next: at + 8 + size };
  };
  const text = (v, at, size) => new TextDecoder().decode(new Uint8Array(v.buffer, at, size));

  const head = await read(0, 26);
  if (text(head, 0, 6) !== 'SNGPKG') throw new Error('Not a .sng file');
  const mask = new Uint8Array(head.buffer, 10, 16);

  const meta = await section(26), ini = {};
  let p = 8;
  for (let n = Number(meta.view.getBigUint64(0, true)); n > 0; n--) {
    const pair = [];
    for (let i = 0; i < 2; i++) {
      const size = meta.view.getInt32(p, true);
      pair.push(text(meta.view, p + 4, size)); p += 4 + size;
    }
    ini[pair[0].toLowerCase()] = pair[1].replace(/<[^>]*>/g, ''); // drop colour tags
  }

  const index = await section(meta.next), files = new Map();
  p = 8;
  for (let n = Number(index.view.getBigUint64(0, true)); n > 0; n--) {
    const len = index.view.getUint8(p), name = text(index.view, p + 1, len).toLowerCase();
    p += 1 + len;
    const size = Number(index.view.getBigUint64(p, true)), at = Number(index.view.getBigUint64(p + 8, true));
    p += 16;
    files.set(name, {
      name,
      async arrayBuffer() {
        const bytes = new Uint8Array((await read(at, size)).buffer);
        for (let i = 0; i < bytes.length; i++) bytes[i] ^= mask[i & 15] ^ (i & 255);
        return bytes.buffer;
      },
    });
  }
  return { ini, files };
}
