# Music and sound effects

All music and effects are original and written as code in `compose.js`: the chord changes, melodies, bass lines and drum parts are spelled out there. The instruments are synthesised with WebAudio: FM electric piano, vibraphone, celesta, flute, Karplus-Strong guitar, harp and upright bass, brushes, ride and shaker.

`render.cjs` renders every item offline in headless Chromium (Playwright), levels it and encodes MP3 with ffmpeg:

    node render.cjs ../../prototype/web/assets/audio            # everything
    node render.cjs ../../prototype/web/assets/audio night deal  # just these

Tracks are rendered with 4 s of tail past the loop point. `manifest.json` records each loop length, and `shared/audio.js` in the game starts each pass exactly one loop later, so the tail rings over the next pass's start.

| Track | Where | Style |
|---|---|---|
| night | main menu, evening ledger | slow ballad in D♭, vibes then flute, rain |
| morning | counter, morning and midday | bossa nova in F, nylon guitar and flute |
| afternoon | counter, shop open | medium swing in B♭, AABA |
| workshop | workbench | D minor, music box and ticking clock |
| studio | design studio | waltz in E♭, harp and glinting bells |
