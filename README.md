# shanur.xyz

My personal site, and a short film called *Singularity*.

Everything on screen is drawn by shader code running in the browser. Nothing is filmed or pre-rendered: the film's frames are drawn on your own machine before and while it plays.

## Run it

```bash
npm install
npm run dev
```

`npm run build` writes the static site to `dist/`.

## Layout

- `index.html`, `src/main.js`, `shaders/world.glsl`: the home page, a valley in Himachal at the current time of day.
- `singularity/`, `src/film.js`, `shaders/film.glsl`: the film.
- `public/studies/`: the shader studies the film is cut from.
- `content/notes/`: notes, one Markdown file each.

## Credits

The film's pictures are built on [GLSL Studies](https://github.com/gokayfem/glsl-studies) by Gökay Aydoğan (MIT). See `public/studies/LICENSE.txt` and `public/studies/THIRD_PARTY_NOTICES.md`. `public/studies/boat.glsl` is a recoloured copy of the library's ship-wake study.
