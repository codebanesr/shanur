# shanur.xyz

My personal site, and a short film called *Singularity*.

Every picture is drawn by shader code: a valley, a candle, a hand on a cave wall. They used to be drawn on the visitor's own machine, which was slow on anything without a good graphics card. Now they are drawn once, here, and the site plays the result. The film is an ordinary video with its words laid over it as text. The home page is one night over the valley, as a set of small stills that scrolling blends together.

## Run it

```bash
npm install
npm run dev
```

`npm run build` writes the static site to `dist/`.

## Layout

- `index.html`, `src/main.js`, `src/night.js`: the home page.
- `singularity/`, `src/film.js`, `src/captions.js`: the film's page, its player and its words.
- `family/`: a private page. What it says is encrypted; see below.
- `film/`: everything that draws the pictures. None of it is sent to visitors.
- `content/notes/`: notes, one Markdown file each.

## Draw the pictures again

This needs Google Chrome, ffmpeg and a decent graphics card.

- `npm run film` renders the film, wide and upright, and encodes it. It carries on from where it stopped. The cut is in `film/cut.js`. After changing a shot, delete that shot's pieces in `build/film` and `build/film-tall`.
- `npm run night` renders the home page's night (`film/home.js`) and measures where its lights are.

## The private page

Put the words in `private/family.json` and photos in `private/photos`, then run `npm run family`. The `private` folder stays out of git. The site gets only an encrypted file, and the link in `private/family-link.txt` is the only thing that opens it. `node family/seal.mjs --new-link` makes a new link and stops the old one working.

## Credits

The film's pictures are built on [GLSL Studies](https://github.com/gokayfem/glsl-studies) by Gökay Aydoğan (MIT). See `film/studies/LICENSE.txt` and `film/studies/THIRD_PARTY_NOTICES.md`.
