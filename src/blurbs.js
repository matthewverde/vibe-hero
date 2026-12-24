// Short texts that take turns on the main menu. Keep each under 25 words, so it can be read
// in well under 10 seconds. Quotes were checked against Wikiquote, facts against Wikipedia.
export const SHOWN_FOR = 15000; // ms

const tip = text => ({ title: 'Tip', text });
const fact = text => ({ title: 'Did you know?', text });
const quote = (who, text) => ({ title: who, text: `“${text}”` });

export const BLURBS = [
  tip('Strum to move through the menus. Green selects, and red goes back.'),
  tip('No guitar? Use A, S, D, F and G for frets, and the up and down arrows to strum.'),
  tip('Need a break? Press plus on the guitar, or Esc on the keyboard, to pause.'),
  tip('A thin colored line between two notes means you can play the second one without strumming.'),
  tip('Wiggle the whammy bar on held notes for extra points. Keep it moving!'),
  tip('Fast section? Strum both up and down instead of only down.'),
  tip('Just missed a note? Strum the next one, even in a run of hammer-ons.'),
  tip('Notes feel early or late? Try Tune timing in Settings.'),
  tip('On single notes, you can keep lower frets held down. Only the highest one counts.'),
  tip('Every 10 notes in a row raises your multiplier, up to 4×.'),
  tip('You can add songs by dragging .sng files onto this page.'),
  tip('Watch the bar under the rings: it shows if you have been early or late lately.'),
  tip('Using a different controller? Set it up under Button mapping in Settings.'),

  fact('Jimi Hendrix mainly played right-handed guitars, turned upside down and restrung.'),
  fact("The neck of Brian May's homemade guitar was made from an old fireplace mantel."),
  fact("Queen's guitarist Brian May has a PhD in astrophysics."),
  fact('Black Sabbath\'s Tony Iommi lost two fingertips at 17. He made his own from a melted plastic bottle.'),
  fact('After a fire injured his hand, jazz great Django Reinhardt played his solos mainly with two fingers.'),
  fact("Def Leppard's drummer, Rick Allen, has played with one arm since the 1980s."),
  fact('Les Paul built an early solid-body electric guitar around a 4×4 wooden post. He called it "The Log".'),
  fact('Chuck Berry\'s "Johnny B. Goode" is traveling through space on the Voyager Golden Record.'),
  fact('Chris Cornell said he wrote "Black Hole Sun" in about 15 minutes.'),
  fact('"Black Magic Woman" was first released by Fleetwood Mac, in 1968. Santana made it famous later.'),
  fact('"My Name Is Jonas" is the very first song on Weezer\'s first album.'),
  fact('"Yesterday" by The Beatles had a working title: "Scrambled Eggs".'),
  fact('Prince sang every vocal and played every instrument on his first album.'),
  fact('Eddie Van Halen played the guitar solo on Michael Jackson\'s "Beat It" for free.'),
  fact('In 2013, Metallica became the first band to play on all seven continents, including Antarctica.'),
  fact('B.B. King called his guitars Lucille, after a woman two men fought over, starting a fire at his show.'),
  fact('The oldest known instruments are flutes made of bone and ivory, about 40,000 years old.'),
  fact('An early electric guitar from the 1930s was nicknamed the "Frying Pan" because of its shape.'),
  fact('Astronaut Chris Hadfield recorded a video of "Space Oddity" aboard the International Space Station.'),

  quote('Jimi Hendrix', 'Blues is easy to play, but hard to feel.'),
  quote('Bob Marley', 'One good thing about music, when it hits you feel no pain.'),
  quote('Charlie Parker', 'Music is your own experience, your own thoughts, your wisdom.'),
  quote('Ray Charles', 'I was born with music inside me.'),
  quote('Duke Ellington', 'There are simply two kinds of music, good music and the other kind.'),
  quote('Miles Davis', "When they make records with all the mistakes in, as well as the rest, then they'll really make jazz records."),
  quote('Frank Zappa', "Classical musicians go to the conservatories, rock 'n' roll musicians go to the garages."),
  quote('Bob Dylan', "Anything I can sing, I call a song. Anything I can't sing, I call a poem."),
  quote('John Lennon', 'If you tried to give rock and roll another name, you might call it Chuck Berry.'),
  quote('Angus Young', 'I just like to get up in front of a crowd and rip it up.'),
  quote('Neil Young', 'Live music is better! Bumper stickers should be issued!'),
];

export function shuffled(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
