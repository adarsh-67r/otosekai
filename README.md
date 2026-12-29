<div align="center">

<a href="https://otosekai.vercel.app"><img src="docs/gameplay.webp" alt="Otosekai. Every song is a world. The runner crosses sky islands, a shrine, a reef, a canyon, flower fields, lava and a city." width="100%"></a>

<br><br>

### Drop in any song and run through the 3D world it makes.

It runs in your browser, it's free, and your songs never leave your device.

<br>

<a href="https://otosekai.vercel.app"><img src="docs/play.webp" alt="Play Otosekai" height="52"></a> &nbsp; <a href="https://ko-fi.com/adarsh67"><img src="docs/kofi.webp" alt="Support on Ko-fi" height="52"></a>

<br><br>

<img src="docs/worlds.webp" alt="The eleven places: snow, coast, sky islands, flower fields, canyon, shrine, lava field, city, tunnel, crystal cave and reef" width="100%">

<br><br>

### Eleven places, set out by your song

Each part of a song becomes a new place, chosen by how it sounds.<br>
The same song always makes the same world.

<br>

<img src="docs/how.webp" alt="How a song becomes a world. Loudness sets the height of the buildings, cliffs and sea rocks. The beat places the street lamps, the obstacles and the waves. The drop gets a ring over the road, drawn from the whole song. The melody bends the road and lays out the notes you collect." width="100%">

<br><br>

### Controls

<kbd>A</kbd> <kbd>D</kbd> change lane &emsp; <kbd>W</kbd> jump &emsp; <kbd>S</kbd> roll &emsp; <kbd>Esc</kbd> pause

The arrow keys work too. On a phone or tablet, swipe instead. Pick up jetpacks, magnets and shields on the way.<br>
Choose several songs and they play one after another.

<br>

</div>

## Run it yourself

```sh
git clone https://github.com/adarsh-67r/otosekai.git
cd otosekai
pnpm install
pnpm dev          # start the game
pnpm build        # build the site into dist/
pnpm test         # test the song analysis and the game rules
pnpm test:sound   # check that the sound stays on the beat
```

Built with TypeScript, Three.js, the Web Audio API and Vite. Works in a recent browser on computers, phones and tablets. MP3, WAV, FLAC and M4A files work.

<details>
<summary>Where things are</summary>

<br>

| File | Purpose |
| --- | --- |
| `src/analysis.ts` | Tempo, beats, loudness, big moments, and each kick, snare and note |
| `src/journey.ts` | Splits a song into parts and picks a place for each |
| `src/run.ts` | Game rules: lanes, obstacles, equipment, scoring |
| `src/runner.ts` | The runner, notes and dust, and how obstacles move |
| `src/obstacles.ts` | The obstacles of every place |
| `src/places.ts`, `src/city.ts`, `src/coast.ts` | The eleven places |
| `src/stage.ts`, `src/world.ts` | Light, weather, road and camera |
| `src/landing.ts`, `src/field.ts` | The landing page |

</details>

## Credits

- Runner model and animations: [Quaternius](https://quaternius.com), Universal Animation Library (CC0)
- Textures: [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com) (CC0)
- Typefaces: [Tektur](https://github.com/hyvyys/Tektur), and [Dela Gothic](https://github.com/syakuzen/DelaGothic) on the street signs (SIL Open Font License)

## Licence

The code is under the [GNU AGPL v3](LICENSE). You can use and change it, but if you put your version online, you must share its source too. The model, textures and fonts keep their own licences.
