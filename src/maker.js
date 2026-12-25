// Turns music into songs with Song Maker, through serve.py. Only works when the game runs on this computer:
// the public site can't do it, and nothing is ever sent there.
import { local } from './telemetry.js';

export const isMusic = file => /\.(mp3|wav|flac|ogg|opus|m4a|aac|wma|mp4|mkv|webm|mov)$/i.test(file.name);
export const isVideoLink = text => /^https:\/\/((www|m|music)\.)?(youtube\.com|youtu\.be)\/\S+$/i.test(text.trim());

const wait = ms => new Promise(r => setTimeout(r, ms));
async function ask(path, options) {
  const r = await fetch(`make/${path}`, options), out = await r.json().catch(() => ({ error: 'The game\'s server didn\'t answer properly.' }));
  if (!r.ok || out.error) throw new Error(out.error ?? `The game's server said ${r.status}.`);
  return out;
}

export async function makerReady() {
  if (!local) return false;
  try { return (await ask('ready')).ready; } catch { return false; }          // an ordinary web server, or an older one
}

// source: a music file or a YouTube link. progress(seconds) is called while it works. Returns the finished song as a File.
export async function makeSong(source, progress = () => {}) {
  if (typeof source === 'string') await ask('link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ link: source.trim() }) });
  else await ask(`file?name=${encodeURIComponent(source.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: source });
  for (;;) {
    const job = await ask('job');
    if (job.state === 'failed') throw new Error(job.why);
    if (job.state === 'done') {
      const r = await fetch('make/song');
      if (!r.ok) throw new Error('The finished song couldn\'t be read.');
      return new File([await r.arrayBuffer()], job.name);
    }
    if (job.state !== 'working') throw new Error('Song Maker stopped.');
    progress(job.seconds);
    await wait(700);
  }
}
