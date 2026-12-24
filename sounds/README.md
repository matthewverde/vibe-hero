# The crowd's sounds

`boo.mp3`, `cheer.mp3` and `nuts.mp3` are 12-second loops, layered from these recordings on Wikimedia Commons, all free to use:

| Recording | By | Licence |
|---|---|---|
| [Soundgoats - Audience Booing](https://commons.wikimedia.org/wiki/File:Soundgoats_-_Audience_Booing.wav) | Brendon | Public domain |
| [Sound Effects - Applause after a concert](https://commons.wikimedia.org/wiki/File:Sound_Effects_-_Applause_after_a_concert.ogg) | Amada44 | CC0 |
| [Hurray](https://commons.wikimedia.org/wiki/File:Hurray.ogg) | starlite | Public domain |
| [Clapping hurray](https://commons.wikimedia.org/wiki/File:Clapping_hurray.ogg) | starlite | Public domain |

`talk.mp3` is a 24-second loop of people chatting. They were generated too: 30 of Piper's voices (see below) making small talk, mixed in a made-up hall.

`shouts.mp3` holds the people shouting, one after another. `src/shouts.js` says where each starts. They aren't recordings of
real people: they were generated with [Chatterbox](https://github.com/resemble-ai/chatterbox) (MIT licence), imitating voices made up by
[Piper](https://github.com/OHF-Voice/piper1-gpl)'s `libritts_r` voice, which was trained on [LibriTTS-R](https://www.openslr.org/141/) (CC BY 4.0).
Speech recognition was used to keep only the takes that can be understood.
