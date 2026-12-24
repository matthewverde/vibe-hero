// The different ways to see the notes. The first one is the default. They differ only in
// how things look: rules, timing and scores are the same in all of them.
import { Renderer } from './render.js';
import { Blocks } from './blocks.js';
import { Road } from './road.js';
import { Orbit } from './orbit.js';
import { Constellation } from './constellation.js';
import { Sheet } from './sheet.js';

export const VIEWS = [
  { id: 'highway', name: 'Highway', about: 'The classic: notes come towards you on a flat road.', View: Renderer },
  { id: 'blocks', name: 'Falling blocks', about: 'Flat, from the front. Misses pile up, and 10 hits in a row clear a line.', View: Blocks },
  { id: 'road', name: 'Rolling road', about: 'The road climbs, drops and turns with the song.', View: Road },
  { id: 'orbit', name: 'Orbit', about: 'A spinning record. Notes turn towards the needle on the right.', View: Orbit },
  // The timing test's instructions would cover the top phrase, so the test uses the highway.
  { id: 'constellation', name: 'Constellation', about: 'Each phrase is a constellation. The frets sweep across its stars.', View: Constellation, tuneOn: 'highway' },
];
// "You lead" always looks like this, because the other views show when to play.
export const SHEET = { id: 'sheet', View: Sheet };
export const findView = id => VIEWS.find(v => v.id === id) ?? VIEWS[0];
