# The films

Three short vertical films for Döküm, drawn frame by frame from code. No template, no stock footage, no generated voice: the pictures are HTML, SVG and canvas, the music is written note by note in Python.

| Film | Length | What happens |
| --- | --- | --- |
| `toplanti` | 26.7 s | 08.55. "What sold best last month?" The meeting is in five minutes and the file has a million rows. |
| `kareler` | 21.3 s | One order fills the screen. The camera pulls back to 2,000 of them, and three questions pour the same squares into three answers. Follow the yellow one. The last frame meets the first, so it loops. |
| `formul` | 20.0 s | The spreadsheet formula that answers a simple question, the errors it gives back, and then the question on its own. |

The figures are what the app really answers for its sample orders, and the pour uses the same code as the home page (`src/components/landing/pour.ts`).

## Render

You need Node 22, Chromium (through Playwright), ffmpeg, and Python 3 with `numpy`, `scipy` and `soundfile`.

```bash
npm ci                  # in the root of the repository
cd video && npm ci
npm run build           # frames, score, mix; about ten minutes on four cores
```

The results are in `video/out`: 9:16 for Reels, Stories, TikTok and Shorts, 4:5 for feeds, and a cover for each film.

While working on a film:

```bash
node render.mjs toplanti --still 0,4.4,9.9     # single frames as PNG
node render.mjs toplanti --draft               # half size, no motion blur
```

`src/settings.js` has an `ADDRESS`. Set it when the site is live and it replaces the last line of every film.

## How it works

- Every film is a function of time (`seek(seconds)`), so any frame can be drawn on its own and in any order. `render.mjs` hands short pieces to four browsers.
- Motion blur is real: a moving frame is the average of eight moments while a camera's shutter would have been open.
- The films report when things happen (`--cues`), down to each of the 2,000 squares landing. `audio/score.py` places the sounds on those times.
- No large part of the screen goes from light to dark and back more than three times a second (measured on the finished films), text stays clear of the buttons that apps draw over a video, and everything can be followed without sound.

## Sounds and licences

All of it may be used in paid advertising, without naming anyone.

- Marimba, vibraphone, piano, glockenspiel and percussion: [VCSL](https://github.com/sgossner/VCSL), CC0 1.0.
- Plucked double bass and violas: [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE), CC0 1.0.
- Printer, keyboard, paper, pen, messages and errors: made in `audio/studio.py` from sine waves and noise.
- Type: Mona Sans and Doto, both SIL Open Font License 1.1.
