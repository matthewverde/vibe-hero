// What the band can wear, and what it costs in amber. How it looks is in outfits.js. A bought item fits every member.
export const SLOTS = { hat: 'Head', eyes: 'Eyes', neck: 'Neck', skin: 'Skin', gear: 'Instrument' };
export const MEMBERS = {
  guitar: { name: 'T-rex', plays: 'Guitar' }, vocals: { name: 'Troodon', plays: 'Vocals' },
  drums: { name: 'Pachycephalosaurus', plays: 'Drums' }, bass: { name: 'Utahraptor', plays: 'Bass' },
};
const item = (slot, id, name, price) => ({ slot, id, name, price });
export const ITEMS = [
  item('hat', 'party', 'Party hat', 40), item('hat', 'santa', 'Santa hat', 50), item('hat', 'beanie', 'Beanie', 60), item('hat', 'cowboy', 'Cowboy hat', 100),
  item('hat', 'headphones', 'Headphones', 120), item('hat', 'top', 'Top hat', 150), item('hat', 'mohawk', 'Mohawk', 180), item('hat', 'viking', 'Viking helmet', 250), item('hat', 'crown', 'Crown', 600),
  item('eyes', 'round', 'Round shades', 60), item('eyes', 'cinema', '3D glasses', 80), item('eyes', 'star', 'Star glasses', 120), item('eyes', 'heart', 'Heart glasses', 120),
  item('neck', 'bow', 'Bow tie', 50), item('neck', 'scarf', 'Scarf', 70), item('neck', 'flowers', 'Flower necklace', 90), item('neck', 'chain', 'Gold chain', 300),
  item('skin', 'arctic', 'Arctic', 150), item('skin', 'candy', 'Candy', 200), item('skin', 'midnight', 'Midnight', 200), item('skin', 'lava', 'Lava', 300), item('skin', 'gold', 'Solid gold', 1000),
  item('gear', 'black', 'Black', 80), item('gear', 'white', 'White', 80), item('gear', 'slime', 'Slime green', 100), item('gear', 'pink', 'Bubblegum pink', 100), item('gear', 'gold', 'Solid gold', 700),
];
export const itemsFor = slot => ITEMS.filter(i => i.slot === slot);
export const findItem = (slot, id) => ITEMS.find(i => i.slot === slot && i.id === id) ?? null;
