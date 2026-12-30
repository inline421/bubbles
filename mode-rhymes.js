/* ===========================================================================
   mode-rhymes.js — "Songs": three nursery rhymes, each with a picture that
   does what the words say.

   The point is not the audio, it is the SYNC. A 15-month-old learns "round
   and round" because the wheels go round on the words "round and round". So
   the animation is driven by which line is currently sounding, never by a
   fixed clock that can drift away from it.

   How a song is driven:
     Each song is a list of cues: { say, act, hold }.
     `say`  - the line, looked up in voice/manifest.json like every other word
              in this app (ARCHITECTURE: say words through the manifest).
     `act`  - what the picture does while that line sounds.
     The player speaks a cue, then waits for Sound to stop being busy, then
     moves on. That is exact to the length of the baked clip, with no table of
     hand-typed timings to go stale.

   If songs/<id>.mp3 is present it is played instead and the cues are driven
   from its currentTime using each cue's `t`. That is the hook for a sung
   recording: drop the file in, fill in `t`, nothing else changes.

   Tapping the picture skips to the next verse - she will want to hear the
   dogs again and should not have to sit through the wipers to get there.

   CSS is injected by this module rather than added to style.css, which both
   sessions on this repo edit and which a whole-file upload has clobbered
   before.
   =========================================================================== */
window.ModeRhymes = (function () {
  "use strict";

  var FACE = "songs/faces/";
  var host, stage, styleEl, wrap, screen = null, timer = null, poll = null;
  var MEASURE = {}, TIMES = {};
  var doorTimer = null;
  /* Deliberately NOT cleared by clearTimers(): that runs after every cue,
     and the doors have to keep swinging across all three cues of the verse. */
  function stopDoors() {
    if (doorTimer) { clearInterval(doorTimer); doorTimer = null; }
  }
  var song = null, cueIx = 0, audio = null;
  var TRACK = {}, URLS = [], tick = null;

  function v() { return (window.CONFIG && window.CONFIG.assetVersion) || ""; }

  /* =======================================================================
     THE SONGS
     ===================================================================== */

  /* ---- 1. The Wheels on the Bus ---------------------------------------
     Every verse names someone she actually knows; the window with that
     person in it is the one that moves. */
  /* Rear window first, front window last. Dad drives, so the windscreen is
     his alone. The drawn bus has seven side windows and nine passengers want
     a seat, so Indie and Harlow get one each - the thing that actually
     needed fixing - and Mum rides with the baby in the front window, which
     is where a mother and a one-year-old would sit anyway. */
  var BUS_SEATS = [["indie"], ["harlow"], ["oma"], ["grandpa"],
                   ["abuela"], ["lauren"], ["mom", "sabrina"]];
  var BUS_DRIVER = "dad";

  /* The verses follow THE RECORDING, in its order, because anything else
     shows one thing on screen while the song sings another.

     Taken from the publisher's own lyric sheet and confirmed against the
     audio (chroma self-similarity finds seven verses at 3.48, 14.65, 25.82,
     36.99, 48.16, 59.30 and 70.47 seconds, every gap 11.17s):

       1 wheels   2 wipers   3 horn   4 doors
       5 driver   6 baby     7 mommy

     The family is kept where the song allows it: Dad drives, so the driver
     verse is his; Sabrina is the baby; Mom is the mommy. The first four are
     about the bus itself, so the whole bus lights up.

     Verses 8 and 9 exist for a longer recording - Grandpa, Abuela, Aunt
     Lauren and Oma, then the dogs. If the file only holds seven they are
     never reached, which is why the list is built to the measured length
     rather than fixed. */
  function busVerse(a, b, c, act, who) {
    return [
      { say: a, act: act, who: who },
      { say: b, act: act, who: who },
      { say: c, act: act, who: who }
    ];
  }

  var BUS_ALL_VERSES = [
    busVerse("The wheels on the bus go round and round",
             "Round and round, round and round",
             "The wheels on the bus go round and round, all through the town",
             "wheels"),
    busVerse("The wipers on the bus go swish swish swish",
             "Swish swish swish, swish swish swish",
             "The wipers on the bus go swish swish swish, all through the town",
             "wipers"),
    busVerse("The horn on the bus goes beep beep beep",
             "Beep beep beep, beep beep beep",
             "The horn on the bus goes beep beep beep, all through the town",
             "horn"),
    busVerse("The doors on the bus go open and shut",
             "Open and shut, open and shut",
             "The doors on the bus go open and shut, all through the town",
             "doors"),
    busVerse("The driver on the bus says move on back",
             "Move on back, move on back",
             "Daddy on the bus says move on back, all through the town",
             "drive", "dad"),
    busVerse("The baby on the bus says wah wah wah",
             "Wah wah wah, wah wah wah",
             "Sabrina on the bus says wah wah wah, all through the town",
             "baby", "sabrina"),
    busVerse("The mommy on the bus says shush shush shush",
             "Shush shush shush, shush shush shush",
             "Mommy on the bus says shush shush shush, all through the town",
             "love", "mom"),
    busVerse("The people on the bus go up and down",
             "Up and down, up and down",
             "Grandpa, Abuela, Aunt Lauren and Oma, all through the town",
             "bob", "grandpa abuela lauren oma"),
    busVerse("The doggies on the bus go woof woof woof",
             "Woof woof woof, woof woof woof",
             "Indie and Harlow go woof woof woof, all through the town",
             "dogs", "indie harlow")
  ];

  function buildBusCues(verses) {
    var out = [], v;
    verses = Math.max(1, Math.min(BUS_ALL_VERSES.length, verses));
    for (v = 0; v < verses; v++) out = out.concat(BUS_ALL_VERSES[v]);
    return out;
  }

  var WHEELS = {
    id: "bus",
    title: "The Wheels on the Bus",
    bg: "linear-gradient(180deg,#8fd3f0 0 64%,#79c268 64% 100%)",
    cues: buildBusCues(7),
    /* Measured verse 11.17s -> lines at 0 / 2.79 / 5.58, which is how it
       is sung: two short lines then a long one over the second half. */
    offsets: [0, 0.25, 0.5],
    rebuild: function (verses) { return buildBusCues(verses); }
  };

  var SPIDER = {
    id: "spider",
    title: "The Itsy Bitsy Spider",
    bg: "linear-gradient(180deg,#7fc4ef 0 88%,#79c268 88% 100%)",
    cues: [
      { say: "The itsy bitsy spider climbed up the water spout", act: "climb" },
      { say: "Down came the rain and washed the spider out",      act: "rain" },
      { say: "Out came the sun and dried up all the rain",        act: "sun" },
      { say: "And the itsy bitsy spider climbed up the spout again", act: "climb" }
    ],
    offsets: [0, 0.25, 0.5, 0.75]
  };

  /* ---- 3. Head, Shoulders, Knees and Toes -----------------------------
     The cue list now follows the song as it is actually sung, because the
     old one did not and the eyes/ears/mouth/nose line landed in the wrong
     place. A verse is four phrases:

       1. Head, shoulders, knees and toes, knees and toes   (6 points)
       2. Head, shoulders, knees and toes, knees and toes   (6 points)
       3. And eyes and ears and mouth and nose              (4 points)
       4. Head, shoulders, knees and toes, knees and toes   (6 points)

     Measured on the recording: 120.0s long, singing from 6.85s to 113.35s,
     phrase 4.35s. 106.5s of singing / 4.35 = 24.5 phrases, i.e. SIX verses
     of four. So the list is six verses of twenty-two points, and the grid
     places the eyes/ears line on the third phrase of each verse, where it
     belongs. If a parent loads a recording with a different number of
     verses the fit check rejects the grid and falls back to spacing. */
  function part(w, id) { return { say: w, act: "point", who: id || w.toLowerCase() }; }

  var HSKT_VERSES = 8;
  function buildHsktCues(verses) {
    var cues = [], v, k;
    var six = ["Head", "Shoulders", "Knees", "Toes", "Knees", "Toes"];
    var four = [["Eyes", "eye"], ["Ears", "ear"], ["Mouth", "mouth"], ["Nose", "nose"]];
    for (v = 0; v < verses; v++) {
      for (k = 0; k < 6; k++) cues.push(part(six[k]));
      for (k = 0; k < 6; k++) cues.push(part(six[k]));
      for (k = 0; k < 4; k++) cues.push(part(four[k][0], four[k][1]));
      for (k = 0; k < 6; k++) cues.push(part(six[k]));
    }
    return cues;
  }
  var BODY = (function () {
    var cues = buildHsktCues(HSKT_VERSES);
    return {
      id: "body",
      title: "Head, Shoulders, Knees and Toes",
      bg: "#f7efe2",
      cues: cues,
      /* Four lines to a verse; six points on each except the eyes/ears line,
         which has four. Measured verse period 13.09s over 106.5s of singing
         = EIGHT verses, not the six this list used to hold. */
      offsets: (function () {
        /* Four lines to a verse, a quarter each. Six points on each line
           except the eyes/ears/mouth/nose line, which has four. */
        var o = [], L, k, pts = [6, 6, 4, 6];
        for (L = 0; L < 4; L++)
          for (k = 0; k < pts[L]; k++) o.push(L / 4 + (k / pts[L]) / 4);
        return o;
      })(),
      rebuild: function (verses) { return buildHsktCues(verses); }
    };
  })();

  var SONGS = [WHEELS, SPIDER, BODY];

  /* =======================================================================
     CSS
     ===================================================================== */
  var CSS = [
    '.rh-wrap{position:absolute;inset:0;overflow:hidden;}',

    /* ---- picker ---- */
    '.rh-pick{position:absolute;inset:0;display:flex;align-items:center;',
      'justify-content:center;gap:clamp(12px,2.4vw,30px);padding:118px 4vw 6vh;',
      'box-sizing:border-box;',
      'background:radial-gradient(120% 90% at 50% 0%,#3c4a86 0%,#26305c 60%,#1b2142 100%);}',
    '.rh-card{position:relative;flex:1 1 0;max-width:430px;aspect-ratio:4/5;',
      'height:auto;max-height:100%;border:0;padding:0;overflow:hidden;cursor:pointer;',
      'border-radius:clamp(18px,2.8vw,30px);background:#fdfbf6;',
      'box-shadow:0 16px 38px rgba(6,10,24,.5),inset 0 0 0 3px rgba(255,255,255,.5);',
      'touch-action:manipulation;-webkit-tap-highlight-color:transparent;',
      'transition:transform .14s;}',
    '.rh-card:active{transform:scale(.97);}',
    '.rh-card img{width:100%;height:100%;object-fit:cover;display:block;',
      '-webkit-user-drag:none;}',
    '.rh-card span{position:absolute;left:0;right:0;bottom:0;',
      'padding:1.4em .7em .75em;color:#fff;text-align:center;',
      'font:800 clamp(15px,2.1vw,26px)/1.22 ui-rounded,"SF Pro Rounded",',
      'system-ui,sans-serif;text-wrap:balance;',
      'background:linear-gradient(0deg,rgba(10,16,34,.94) 30%,rgba(10,16,34,0));}',

    /* ---- player ---- */
    '.rh-play{position:absolute;inset:0;',
      'background:linear-gradient(180deg,#8fd3f0 0 64%,#79c268 64% 100%);}',
    '.rh-play svg.rh-stage{position:absolute;inset:0;width:100%;height:100%;}',
    '.rh-play svg.rh-bg{position:absolute;inset:0;width:100%;height:100%;}',
    '.rh-line{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom) + 3.2vh);',
      'transform:translateX(-50%);max-width:92vw;text-align:center;',
      'font:800 clamp(19px,3.1vw,38px)/1.25 ui-rounded,"SF Pro Rounded",system-ui,sans-serif;',
      'color:#fff;paint-order:stroke fill;-webkit-text-stroke:7px rgba(9,13,20,.78);',
      'text-shadow:0 4px 18px rgba(0,0,0,.55);pointer-events:none;}',
    '.rh-scrim{position:absolute;left:0;right:0;bottom:0;height:22%;pointer-events:none;',
      'background:linear-gradient(0deg,rgba(10,16,30,.42),rgba(10,16,30,0));}',
    '.rh-back{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom) + 3.2vh);',
      'transform:translateX(-50%);z-index:5;border:0;border-radius:999px;cursor:pointer;',
      'background:rgba(255,255,255,.9);color:#23304f;padding:.5em 1.3em;',
      'font:800 clamp(14px,1.9vw,22px)/1 ui-rounded,system-ui,sans-serif;',
      'box-shadow:0 4px 14px rgba(8,12,26,.3);touch-action:manipulation;}',

    /* ---- bus ----
       The bus is an <img>; every moving part is a div laid over it at a
       measured percentage, so these rules position nothing by eye. */
    '.rh-bg{position:absolute;inset:0;width:100%;height:100%;}',
    '.rh-bus{position:absolute;left:50%;bottom:21%;width:76%;max-width:1000px;',
      'animation:rh-bump .62s ease-in-out infinite;}',
    '.rh-bus.hop{animation:rh-hop .5s ease-in-out infinite;}',
    '@keyframes rh-bump{0%,100%{transform:translate(-50%,0) rotate(0deg)}',
      '50%{transform:translate(-50%,-1.1%) rotate(-.25deg)}}',
    '@keyframes rh-hop{0%,100%{transform:translate(-50%,0) rotate(0deg)}',
      '40%{transform:translate(-50%,-3%) rotate(-.6deg)}}',
    '.rh-busimg{width:100%;height:auto;display:block;',
      'filter:drop-shadow(0 6px 10px rgba(20,40,20,.22));}',
    '.rh-seat{position:absolute;overflow:hidden;border-radius:14%/10%;',
      'transition:opacity .3s,box-shadow .3s;}',
    '.rh-seat img{position:absolute;object-fit:cover;object-position:center;}',
    '.rh-seat.dim{opacity:.4;}',
    '.rh-seat.bob img{animation:rh-bob .86s ease-in-out infinite;}',
    '@keyframes rh-bob{0%,100%{transform:translateY(7%)}50%{transform:translateY(-9%)}}',
    '.rh-seat.pulse{animation:rh-glow .9s ease-in-out infinite;}',
    '@keyframes rh-glow{0%,100%{box-shadow:0 0 0 0 rgba(255,232,135,0)}',
      '50%{box-shadow:0 0 0 .5vw rgba(255,232,135,.95)}}',
    '.rh-seat.rock img{transform-origin:50% 85%;',
      'animation:rh-rock 1.1s ease-in-out infinite;}',
    '@keyframes rh-rock{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}',
    '.rh-wheel{position:absolute;animation:rh-spin .8s linear infinite;}',
    '.rh-wheel.fast{animation-duration:.32s;}',
    '.rh-wheel svg{width:100%;height:100%;display:block;}',
    '@keyframes rh-spin{to{transform:rotate(360deg)}}',
    '.rh-wiper{position:absolute;width:.55%;background:#3b4250;border-radius:3px;',
      'transform-origin:50% 100%;opacity:0;}',
    '.rh-wiper.on{opacity:1;animation:rh-wipe .72s ease-in-out infinite;}',
    '@keyframes rh-wipe{0%,100%{transform:rotate(-28deg)}50%{transform:rotate(28deg)}}',
    '.rh-horn{position:absolute;left:92%;top:46%;width:14%;aspect-ratio:1;',
      'border-radius:50%;opacity:0;pointer-events:none;',
      'background:radial-gradient(circle,rgba(255,247,204,.95),rgba(255,247,204,0) 70%);}',
    '.rh-horn.on{animation:rh-flash .42s steps(1) infinite;}',
    '@keyframes rh-flash{0%,49%{opacity:1}50%,100%{opacity:0}}',
    '.rh-heart{position:absolute;left:45%;top:-6%;width:8%;opacity:0;}',
    '.rh-heart svg{width:100%;height:auto;display:block;}',
    '.rh-heart.on{opacity:1;animation:rh-float 1.6s ease-out infinite;}',
    '@keyframes rh-float{0%{opacity:0;transform:translateY(20%) scale(.6)}',
      '25%{opacity:1}100%{opacity:0;transform:translateY(-150%) scale(1.15)}}',
    '.rh-scroll{transform-box:view-box;',
      'animation:rh-scroll 5.5s linear infinite;}',
    '@keyframes rh-scroll{from{transform:translateX(0)}',
      'to{transform:translateX(-100%)}}',

    /* ---- spider ---- */
    '.rh-spider{transform-box:view-box;transform-origin:center;',
      'transition:transform 3.2s cubic-bezier(.4,0,.5,1);}',
    '.rh-spider.up{transform:translateY(-44%);}',
    '.rh-spider.down{transform:translateY(12%);transition-duration:1.1s;',
      'transition-timing-function:cubic-bezier(.6,0,.9,.4);}',
    '.rh-rain{opacity:0;transition:opacity .5s;}',
    '.rh-rain.on{opacity:1;}',
    '.rh-drop{animation:rh-fall 1s linear infinite;}',
    '@keyframes rh-fall{from{transform:translateY(-14%)}to{transform:translateY(120%)}}',
    '.rh-sun{transform-box:fill-box;transform-origin:center;transition:transform .9s,opacity .9s;',
      'transform:scale(.55);opacity:.5;}',
    '.rh-sun.on{transform:scale(1.15);opacity:1;}',

    /* ---- body ---- */
    /* ---- the bus doors ------------------------------------------------
       Colours sampled from the artwork so the shut door is invisible:
       leaf #f8c72b, linework #4d260a. */
    '.rh-door{position:absolute;overflow:hidden;border-radius:2px;}',
    '.rh-doorway{position:absolute;inset:0;background:linear-gradient(180deg,#3a2410,#241607);}',
    '.rh-leaf{position:absolute;top:0;height:100%;width:50%;background:#f8c72b;',
    '  border:2px solid #4d260a;box-sizing:border-box;',
    '  transition:transform .42s cubic-bezier(.4,0,.2,1);}',
    '.rh-leaf-l{left:0;transform-origin:left center;}',
    '.rh-leaf-r{right:0;transform-origin:right center;}',
    '.rh-door.open .rh-leaf-l{transform:scaleX(.14);}',
    '.rh-door.open .rh-leaf-r{transform:scaleX(.14);}',
    '.rh-part{opacity:0;transition:opacity .18s;}',
    '.rh-part.on{opacity:1;animation:rh-ring .72s ease-out infinite;}',
    /* the Head/Shoulders screen: her own picture with rings laid over it */
    '.rh-body{position:absolute;inset:0;display:flex;align-items:center;',
    '  justify-content:center;background:#f7efe2;}',
    '.rh-figure{position:relative;height:94%;aspect-ratio:var(--char-ar,583/1195);}',
    '.rh-char{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;}',
    '.rh-body .rh-part{position:absolute;transform:translate(-50%,-50%);',
    '  border:6px solid #ff5f8d;border-radius:50%;box-sizing:border-box;',
    '  box-shadow:0 0 0 3px rgba(255,255,255,.8),0 0 14px rgba(255,95,141,.45);}',
    /* The shared rh-ring keyframes animate `transform`, which would wipe out
       the translate that centres these rings on the part - they ended up
       down and to the right of the knee. This one keeps the centring. */
    '.rh-body .rh-part.on{animation:rh-ring-b .9s ease-in-out infinite;}',
    '@keyframes rh-ring-b{',
    '  0%{transform:translate(-50%,-50%) scale(.9);opacity:1}',
    '  50%{transform:translate(-50%,-50%) scale(1.08);opacity:.85}',
    '  100%{transform:translate(-50%,-50%) scale(.9);opacity:1}}',
    '@keyframes rh-ring{0%{transform:scale(.8);opacity:1}100%{transform:scale(1.35);opacity:0}}',

    '@media (prefers-reduced-motion:reduce){.rh-wrap *{animation:none!important}}'
  ].join("");

  /* =======================================================================
     PICTURES
     ===================================================================== */

  /* ---------------------------------------------------------------------
     The bus is a drawn illustration (songs/bus.webp), not shapes I coded.
     Everything that has to MOVE is laid over it in boxes measured out of
     that image: the seven window openings, the windscreen and the two wheel
     hubs were found by colour-detecting the blue glass and the grey hubcaps,
     so the overlays sit exactly on the art rather than being eyeballed.
     If the bus image is ever regenerated, re-measure; do not nudge by hand.
     --------------------------------------------------------------------- */
  var BUS = {
    windows: [{l:5.551,t:20.217,w:6.505,h:22.174},{l:14.397,t:20.217,w:6.592,h:22.174},{l:23.244,t:20.217,w:6.592,h:22.174},{l:32.177,t:20.217,w:6.505,h:22.174},{l:41.023,t:20.217,w:6.592,h:22.174},{l:49.957,t:20.217,w:6.505,h:22.174},{l:58.803,t:20.217,w:6.592,h:22.174}],
    screen: {l:79.532,t:20.0,w:4.77,h:22.391},
    wheels: [{l:18.994,t:68.478,w:12.142,h:30.435},{l:81.873,t:68.478,w:12.142,h:30.435}]
  };

  function at(b) {
    return 'left:' + b.l + '%;top:' + b.t + '%;width:' + b.w + '%;height:' + b.h + '%';
  }

  /* The face crops are cut to the window's own shape (26:46 for a passenger
     window) and centred on each head, so the overlay needs no object-position
     fudging - "cover" and "center" land them square in the opening. The two
     dogs share the rear window STACKED, not side by side: half a window is
     nearly square, which suits a dog's head, whereas half of a tall narrow
     window is a letterbox nothing fits in. */
  function seatBox(who, b, imgs, stack) {
    var inner = imgs.map(function (id, i) {
      var pos = stack
        ? 'width:100%;height:' + (100 / imgs.length) + '%;top:' +
          (i * 100 / imgs.length) + '%;left:0'
        : 'height:100%;width:' + (100 / imgs.length) + '%;top:0;left:' +
          (i * 100 / imgs.length) + '%';
      return '<img src="' + FACE + id + '.webp' + v() + '" alt="" ' +
             'draggable="false" style="' + pos + '">';
    }).join("");
    return '<div class="rh-seat" data-who="' + who + '" style="' + at(b) + '">' +
           inner + '</div>';
  }

  /* bolts on a ring, drawn over the drawn hubcap. The illustration's own hub
     is radially symmetric, so without these the wheel could spin all day and
     look perfectly still. */
  function hub(b) {
    var bolts = "", i, a;
    for (i = 0; i < 6; i++) {
      a = i * 60 * Math.PI / 180;
      bolts += '<circle cx="' + (50 + Math.cos(a) * 26).toFixed(1) +
               '" cy="' + (50 + Math.sin(a) * 26).toFixed(1) + '" r="7" fill="#4a525c"/>';
    }
    return '<div class="rh-wheel" style="' + at(b) + '">' +
      '<svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<circle cx="50" cy="50" r="34" fill="none" stroke="#8c959f" stroke-width="5"/>' +
      bolts + '</svg></div>';
  }

  function busScene() {
    var s = '<svg class="rh-bg" viewBox="0 0 400 280" preserveAspectRatio="none">' +
      '<defs><linearGradient id="rh-sky" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#8fd3f0"/><stop offset="1" stop-color="#dff1fa"/>' +
      '</linearGradient></defs>' +
      '<rect width="400" height="280" fill="url(#rh-sky)"/>' +
      '<g fill="#ffffff" opacity=".82">' +
      '<ellipse cx="74" cy="40" rx="36" ry="15"/><ellipse cx="100" cy="32" rx="24" ry="17"/>' +
      '<ellipse cx="296" cy="30" rx="30" ry="13"/><ellipse cx="320" cy="23" rx="20" ry="14"/>' +
      '<ellipse cx="196" cy="62" rx="26" ry="11" opacity=".7"/></g>' +
      '<rect x="0" y="186" width="400" height="94" fill="#79c268"/>' +
      '<rect x="0" y="200" width="400" height="46" fill="#5c646d"/></svg>';

    /* scenery and lane markings slide past; drawn twice for a seamless loop */
    var strip = "", dash = "", i;
    for (i = 0; i < 8; i++) {
      var x = i * 50;
      strip += '<circle cx="' + (x + 12) + '" cy="168" r="16" fill="#4fa649"/>' +
               '<rect x="' + (x + 9) + '" y="168" width="6" height="18" fill="#8a6239"/>' +
               '<rect x="' + (x + 30) + '" y="154" width="16" height="32" rx="2" fill="#e8d9c0"/>' +
               '<path d="M' + (x + 27) + ' 154 l11 -9 l11 9 Z" fill="#c0705c"/>';
    }
    for (i = 0; i < 14; i++)
      dash += '<rect x="' + (i * 30) + '" y="221" width="16" height="4" rx="2" fill="#f3f0e4"/>';
    s += '<svg class="rh-bg rh-bg2" viewBox="0 0 400 280" preserveAspectRatio="none">' +
      '<g class="rh-scroll"><g>' + strip + dash + '</g>' +
      '<g transform="translate(400,0)">' + strip + dash + '</g></g></svg>';

    /* ---- the bus ---- */
    /* The doors verse. The bus is a drawn picture, so the door is painted on
       and cannot move by itself. These two leaves sit exactly on top of the
       one in the artwork - the box was measured from the image by finding
       the three vertical lines of the bi-fold door at x=745, 797 and 850 of
       1100, running y=82..375 of 439 - and fold back to show the stairwell
       behind. With the leaves shut it is pixel-for-pixel the drawn door, so
       nothing looks different until the verse starts. */
    var DOOR = {"left": 67.73, "top": 18.68, "width": 9.64, "height": 66.74};
    var b = '<div class="rh-bus"><img class="rh-busimg" src="songs/bus.webp' + v() +
            '" alt="" draggable="false">';
    /* back to front, then the driver */
    for (i = 0; i < BUS_SEATS.length && i < BUS.windows.length; i++)
      b += seatBox(BUS_SEATS[i].join(" "), BUS.windows[i], BUS_SEATS[i],
                   BUS_SEATS[i].length > 1);
    b += seatBox(BUS_DRIVER, BUS.screen, [BUS_DRIVER]);
    b += '<div class="rh-door" style="left:' + DOOR.left + '%;top:' + DOOR.top +
         '%;width:' + DOOR.width + '%;height:' + DOOR.height + '%">' +
           '<span class="rh-doorway"></span>' +
           '<i class="rh-leaf rh-leaf-l"></i><i class="rh-leaf rh-leaf-r"></i>' +
         '</div>';
    b += hub(BUS.wheels[0]) + hub(BUS.wheels[1]);
    b += '<div class="rh-wiper" style="left:79.6%;top:30%;height:12%"></div>';
    b += '<div class="rh-wiper" style="left:82.6%;top:30%;height:12%"></div>';
    b += '<div class="rh-horn"></div>';
    b += '<div class="rh-heart"><svg viewBox="0 0 40 38" aria-hidden="true">' +
         '<path d="M20 36 L4 20 Q-3 11 6 5 Q14 0 20 9 Q26 0 34 5 Q43 11 36 20 Z" fill="#f2778f"/>' +
         '</svg></div>';
    b += '</div>';
    return s + b;
  }

  function spiderScene() {
    var s = '<svg class="rh-stage" viewBox="0 0 400 280" preserveAspectRatio="xMidYMid meet">';
    s += '<defs><linearGradient id="rh-sky2" x1="0" y1="0" x2="0" y2="1">' +
         '<stop offset="0" stop-color="#7fc4ef"/><stop offset="1" stop-color="#e3f3fb"/>' +
         '</linearGradient></defs>';
    s += '<rect width="400" height="280" fill="url(#rh-sky2)"/>';
    s += '<g class="rh-sun"><circle cx="64" cy="58" r="27" fill="#ffe066"/>' +
         '<circle cx="64" cy="58" r="40" fill="#ffe066" opacity=".3"/>' +
         '<circle cx="55" cy="53" r="3.2" fill="#c98a13"/><circle cx="73" cy="53" r="3.2" fill="#c98a13"/>' +
         '<path d="M54 66 q10 8 20 0" stroke="#c98a13" stroke-width="3" fill="none" stroke-linecap="round"/></g>';
    /* the wall the spout runs down */
    s += '<rect x="232" y="0" width="168" height="280" fill="#e6d6bd"/>';
    var br = "", r, c;
    for (r = 0; r < 11; r++)
      for (c = 0; c < 6; c++)
        br += '<rect x="' + (236 + c * 33 + (r % 2 ? 16 : 0)) + '" y="' + (r * 26 + 2) +
              '" width="30" height="23" rx="2" fill="#d9c3a2"/>';
    s += br;
    s += '<rect x="254" y="0" width="22" height="280" rx="5" fill="#b9c3cc"/>';
    s += '<rect x="254" y="0" width="7" height="280" fill="#d4dde4"/>';
    s += '<rect x="248" y="54" width="34" height="9" rx="3" fill="#9aa5b1"/>';
    s += '<rect x="248" y="166" width="34" height="9" rx="3" fill="#9aa5b1"/>';
    s += '<rect x="0" y="246" width="400" height="34" fill="#79c268"/>';
    /* rain */
    var drops = "", d, x, delay;
    for (d = 0; d < 28; d++) {
      x = 8 + (d * 14) % 388; delay = ((d * 137) % 100) / 100;
      drops += '<rect class="rh-drop" x="' + x + '" y="0" width="2.6" height="16" rx="1.3" ' +
               'fill="#6fb8e8" opacity=".85" style="animation-delay:' + delay + 's"/>';
    }
    s += '<g class="rh-rain">' + drops +
         '<ellipse cx="140" cy="46" rx="60" ry="26" fill="#aebcc6"/>' +
         '<ellipse cx="190" cy="52" rx="46" ry="21" fill="#c3ced6"/></g>';
    /* the spider, parked at the foot of the spout */
    s += '<g class="rh-spider"><g transform="translate(265,218)">' +
         '<g stroke="#2a2f36" stroke-width="3" fill="none" stroke-linecap="round">' +
         '<path d="M-7 -2 l-14 -9 l-6 6"/><path d="M-7 2 l-15 2 l-5 8"/>' +
         '<path d="M-7 6 l-13 10 l-3 9"/><path d="M-5 9 l-7 13 l2 8"/>' +
         '<path d="M7 -2 l14 -9 l6 6"/><path d="M7 2 l15 2 l5 8"/>' +
         '<path d="M7 6 l13 10 l3 9"/><path d="M5 9 l7 13 l-2 8"/></g>' +
         '<ellipse cx="0" cy="3" rx="11" ry="10" fill="#4b3a2f"/>' +
         '<circle cx="0" cy="-7" r="7.5" fill="#5c4738"/>' +
         '<circle cx="-3" cy="-9" r="2.2" fill="#fff"/><circle cx="3" cy="-9" r="2.2" fill="#fff"/>' +
         '<circle cx="-3" cy="-9" r="1.1" fill="#1b1b22"/><circle cx="3" cy="-9" r="1.1" fill="#1b1b22"/>' +
         '</g></g>';
    s += '</svg>';
    return s;
  }

  /* The figure is the one she already knows from the Me tile - the parent's
     imported photo of her if there is one, otherwise the bundled illustration.
     Drawing a second, different child here was confusing and looked cheap.

     The ring positions are percentages of the picture, measured on the real
     artwork and checked by eye. CONFIG.bodyParts has no shoulders, knees or
     toes (the Me tile never needed them), so when a parent HAS calibrated
     their own photo those three are derived from the parts they did place:
     shoulders just above the arms, knees between leg and foot, toes at the
     foot. That is approximate, and it is still far better than drawing a
     stranger. */
  var BODY_RINGS = {
    head:      { x: 50,   y: 19.5, w: 60, h: 33 },
    shoulders: { x: 50,   y: 42,   w: 80, h: 12 },
    knees:     { x: 50,   y: 76,   w: 56, h: 10 },
    toes:      { x: 50,   y: 95.5, w: 84, h: 8  },
    eye:       { x: 55.7, y: 25.1, w: 32, h: 9  },
    ear:       { x: 29.5, y: 27.5, w: 13, h: 8  },
    nose:      { x: 56,   y: 28.2, w: 9,  h: 5.5 },
    mouth:     { x: 56.5, y: 32.5, w: 13, h: 6  }
  };

  function ringsFromCalibration(cal) {
    if (!cal) return BODY_RINGS;
    function pt(id) { return cal[id]; }
    var r = {}, k;
    for (k in BODY_RINGS) r[k] = BODY_RINGS[k];
    var el = pt("eye-l"), er = pt("eye-r"), ea = pt("ear"),
        no = pt("nose"), mo = pt("mouth"), ha = pt("hair"),
        al = pt("arm-l"), ar = pt("arm-r"),
        ll = pt("leg-l"), lr = pt("leg-r"),
        fl = pt("foot-l"), fr = pt("foot-r");
    if (el && er) r.eye = { x:(el.x+er.x)/2, y:(el.y+er.y)/2,
                            w: Math.abs(er.x-el.x)+16, h: 9 };
    if (ea)       r.ear   = { x:ea.x, y:ea.y, w:13, h:8 };
    if (no)       r.nose  = { x:no.x, y:no.y, w:9,  h:5.5 };
    if (mo)       r.mouth = { x:mo.x, y:mo.y, w:13, h:6 };
    if (ha && mo) r.head  = { x:(ha.x+mo.x)/2, y:(ha.y+mo.y)/2,
                              w:60, h:Math.max(22,(mo.y-ha.y)*2.4) };
    if (al && ar) r.shoulders = { x:(al.x+ar.x)/2, y:Math.max(0,(al.y+ar.y)/2-6),
                                  w:Math.abs(ar.x-al.x)+10, h:12 };
    if (ll && lr && fl && fr) {
      r.knees = { x:(ll.x+lr.x)/2, y:((ll.y+lr.y)/2 + (fl.y+fr.y)/2)/2,
                  w:Math.abs(lr.x-ll.x)+22, h:10 };
      r.toes  = { x:(fl.x+fr.x)/2, y:Math.min(99,(fl.y+fr.y)/2+2.5),
                  w:Math.abs(fr.x-fl.x)+26, h:8 };
    }
    return r;
  }

  function bodyScene() {
    /* Built as HTML, not SVG, because the picture is a photo or a bitmap and
       the rings have to sit on top of it in its own coordinates. */
    return '<div class="rh-body"><div class="rh-figure">' +
           '<img class="rh-char" alt="" draggable="false">' +
           '</div></div>';
  }

  /* Fills in the picture and lays the rings over it. Async, because the
     parent's photo lives in IndexedDB. */
  function fillBodyScene(root) {
    var fig = root.querySelector(".rh-figure");
    var img = root.querySelector(".rh-char");
    if (!fig || !img) return;

    function layout(rings) {
      var html = "", k;
      for (k in rings) {
        var r = rings[k];
        html += '<i class="rh-part" data-part="' + k + '" style="' +
                'left:' + r.x + '%;top:' + r.y + '%;' +
                'width:' + r.w + '%;height:' + r.h + '%"></i>';
      }
      fig.insertAdjacentHTML("beforeend", html);
    }
    function sized() {
      if (img.naturalWidth && img.naturalHeight)
        fig.style.setProperty("--char-ar", img.naturalWidth + " / " + img.naturalHeight);
    }
    img.addEventListener("load", sized);

    var C = window.CONFIG || {};
    if (window.Store && window.Store.getCharacter) {
      window.Store.getCharacter().then(function (rec) {
        if (rec && rec.blob) {
          try {
            var u = URL.createObjectURL(rec.blob);
            URLS.push(u);
            img.src = u;
            layout(ringsFromCalibration(window.Store.getCalibration && window.Store.getCalibration()));
            return;
          } catch (e) {}
        }
        img.src = (C.characterSrc || "character.webp") + (C.assetVersion || "");
        layout(BODY_RINGS);
      }).catch(function () {
        img.src = (C.characterSrc || "character.webp") + (C.assetVersion || "");
        layout(BODY_RINGS);
      });
    } else {
      img.src = (C.characterSrc || "character.webp") + (C.assetVersion || "");
      layout(BODY_RINGS);
    }
    if (img.complete && img.naturalWidth) sized();
  }

  var SCENE = { bus: busScene, spider: spiderScene, body: bodyScene };
  /* Screens that need work doing after their markup is in the document. */
  var AFTER = { body: fillBodyScene };

  /* =======================================================================
     WHAT EACH LINE DOES TO THE PICTURE
     ===================================================================== */
  function applyBus(root, cue) {
    var seats = root.querySelectorAll(".rh-seat");
    var who = " " + (cue.who || "") + " ";
    [].forEach.call(seats, function (g) {
      /* a window can hold more than one passenger, so it lights up if ANY
         of the people in it is the one being sung about */
      var on = g.getAttribute("data-who").split(" ").some(function (id) {
        return who.indexOf(" " + id + " ") >= 0;
      });
      g.classList.toggle("dim", !!cue.who && !on);
      g.classList.toggle("bob", on && cue.act === "bob");
      g.classList.toggle("pulse", on && (cue.act === "love" || cue.act === "dogs"));
      g.classList.toggle("rock", on && cue.act === "baby");
    });
    [].forEach.call(root.querySelectorAll(".rh-wiper"), function (e) {
      e.classList.toggle("on", cue.act === "wipers");
    });
    /* "doors" and "drive" are verses from the recording's own order. The
       doors open and shut on a timer for as long as that verse is singing;
       anything else shuts them and clears the timer. */
    var door = root.querySelector(".rh-door");
    if (door) {
      if (doorTimer) { clearInterval(doorTimer); doorTimer = null; }
      if (cue.act === "doors") {
        door.classList.add("open");
        doorTimer = setInterval(function () {
          door.classList.toggle("open");
        }, 820);
      } else {
        door.classList.remove("open");
      }
    }
    [].forEach.call(root.querySelectorAll(".rh-wheel"), function (e) {
      e.classList.toggle("fast", cue.act === "wheels");
    });
    var horn = root.querySelector(".rh-horn");
    if (horn) horn.classList.toggle("on", cue.act === "horn");
    var bus = root.querySelector(".rh-bus");
    if (bus) bus.classList.toggle("hop", cue.act === "horn");
    var heart = root.querySelector(".rh-heart");
    if (heart) heart.classList.toggle("on", cue.act === "love");
    if (cue.act === "dogs" && window.Sound) {
      setTimeout(function () { try { window.Sound.call("woof"); } catch (e) {} }, 240);
    }
  }

  function applySpider(root, cue) {
    var sp = root.querySelector(".rh-spider");
    var rain = root.querySelector(".rh-rain");
    var sun = root.querySelector(".rh-sun");
    if (!sp) return;
    sp.classList.remove("up", "down");
    if (cue.act === "climb") { void sp.offsetWidth; sp.classList.add("up"); }
    if (cue.act === "rain") { void sp.offsetWidth; sp.classList.add("down"); }
    if (rain) rain.classList.toggle("on", cue.act === "rain");
    if (sun) sun.classList.toggle("on", cue.act === "sun");
  }

  function applyBody(root, cue) {
    [].forEach.call(root.querySelectorAll(".rh-part"), function (e) {
      e.classList.toggle("on", cue.act === "point" &&
                              e.getAttribute("data-part") === cue.who);
    });
  }

  var APPLY = { bus: applyBus, spider: applySpider, body: applyBody };

  /* =======================================================================
     THE PLAYER
     ===================================================================== */
  function clearTimers() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (poll) { clearInterval(poll); poll = null; }
    if (tick) { clearInterval(tick); tick = null; }
  }

  function stopTrack() {
    if (!audio) return;
    try { audio.onended = null; audio.pause(); } catch (e) {}
    audio = null;
  }

  function showLine(text) {
    var el = screen && screen.querySelector(".rh-line");
    if (el) el.textContent = text;
  }

  function runCue() {
    if (!song || !screen) return;
    if (cueIx >= song.cues.length) { toPicker(); return; }
    var cue = song.cues[cueIx];
    (APPLY[song.id] || function () {})(screen, cue);
    showLine(cue.say);

    var started = false;
    if (window.Sound) started = window.Sound.say(cue.say);

    /* Advance when the clip has finished, not on a guessed duration. If the
       word fell through to the device voice there is nothing to wait on, so
       fall back to a length based on the text.

       Wait for waiting() as well as busy(), not just busy(). They are two
       different clocks: busy() ends with the audio, waiting() runs on for
       CONFIG.tapGapMs after it, and say() REFUSES while waiting() is true.
       Polling busy() alone meant the next line was requested inside that gap,
       say() returned false, and every second line of every song was silent
       while the picture carried on as though it had sung.

       And there is a floor as well as a ceiling. audio.js warms the clip
       cache gently in the background, so early on a line can be requested
       before its mp3 has decoded; say() then falls through to the device
       voice, which reports nothing at all, busy() never goes true and the
       song would sprint through every verse in a second. The floor is a
       conservative estimate of how long the words take to speak, so the
       picture keeps time either way. */
    clearTimers();
    var floorMs = Math.min(6000, 300 + cue.say.length * 60);
    var t0 = Date.now();
    if (started && window.Sound && window.Sound.busy) {
      poll = setInterval(function () {
        var el = Date.now() - t0;
        var stillGoing = window.Sound.busy() ||
                         (window.Sound.waiting && window.Sound.waiting());
        if ((!stillGoing && el >= floorMs) || el > 14000) {
          clearTimers();
          cueIx++;
          timer = setTimeout(runCue, 120);
        }
      }, 90);
    } else {
      timer = setTimeout(function () { cueIx++; runCue(); }, floorMs + 400);
    }
  }

  /* ---- fitting the words to a real recording ---------------------------
     The first version divided the file evenly across the cues. That is wrong
     in two ways, and both were audible.

     One: a recording starts with an instrumental intro and ends with an
     outro. Dividing the WHOLE file puts every line late.

     Two: the lines inside a verse are not the same length. Measured on the
     Wheels on the Bus recording: the file is 91.1s, the singing runs from
     1.6s to 87.5s, and the musical phrase is 5.55s (found by autocorrelating
     the loudness envelope - the peak is unambiguous). A verse is two
     phrases, 11.1s, and it divides 2.8 / 2.8 / 5.5, because the third line
     ("...all through the town") is twice the length of the first two.
     Splitting it into equal thirds fired line three about a second early,
     every verse, which is exactly the drift that was reported.

     So: decode the file once, find where the singing actually starts and
     stops, and lay the cues out across THAT span, weighted by how long each
     line takes to say. Where a song also declares a phrase grid, and the
     measured phrase agrees with the span to within 12%, the grid wins,
     because it is musically exact rather than proportional.

     All of this is measured from whatever file the parent loaded, so it
     works for any recording, not just the one it was tuned on. */

  function envelopeOf(buf, sr, win) {
    var hop = Math.round(sr * win), e = [], i, j, sum;
    for (i = 0; i + hop <= buf.length; i += hop) {
      sum = 0;
      for (j = i; j < i + hop; j++) sum += buf[j] * buf[j];
      e.push(Math.sqrt(sum / hop));
    }
    return e;
  }

  /* The verse period, found by autocorrelating the ONSET pattern rather
     than the loudness. Loudness autocorrelation kept landing on the phrase
     (half a verse) and on neighbouring values a few percent out, and a few
     percent compounds into seconds by the last verse - which is what "it
     trails as it goes on" was. Onsets are where syllables start, so the
     repeat shows up cleanly: on the real files this returns 11.16s for
     Wheels on the Bus and 13.09s for Head, Shoulders, Knees and Toes, each
     with its own double (22.3 / 26.2) as the second peak, which is what a
     true period looks like. */
  function versePeriod(flux, win) {
    var n = flux.length, i, lag, mean = 0;
    for (i = 0; i < n; i++) mean += flux[i];
    mean /= n || 1;
    var x = new Array(n);
    for (i = 0; i < n; i++) x[i] = flux[i] - mean;
    var lo = Math.round(5 / win), hi = Math.round(30 / win);
    var best = 0, bestLag = 0, s, c;
    for (lag = lo; lag <= hi && lag < n - 20; lag++) {
      s = 0; c = 0;
      for (i = 0; i + lag < n; i++) { s += x[i] * x[i + lag]; c++; }
      s /= (c || 1);
      if (s > best) { best = s; bestLag = lag; }
    }
    return bestLag * win;
  }

  /* Measured on the real recordings: Wheels on the Bus has a quiet count-in
     from 1.25s and the singing does not start until 3.5s; Head, Shoulders
     has 6.85s of introduction. Taking the first sound as the first word put
     every verse nearly two seconds early and the error carried all the way
     down the song - which is exactly what "the wipers start before they
     happen" is. So the measurement is made through a 320-3200 Hz band, where
     a voice lives and a backing track mostly does not, and it needs the level
     to HOLD rather than blip once. */
  function analyse(blob) {
    var AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AC || !blob.arrayBuffer) return Promise.resolve(null);
    var WIN = 0.05, dur = 0;
    return blob.arrayBuffer().then(function (buf) {
      return new AC(1, 44100, 44100).decodeAudioData(buf);
    }).then(function (ab) {
      dur = ab.duration;
      var sr = ab.sampleRate, n = ab.getChannelData(0).length;
      var off = new AC(1, n, sr);
      var src = off.createBufferSource(); src.buffer = ab;
      var hp = off.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 320;
      var lp = off.createBiquadFilter(); lp.type = "lowpass";  lp.frequency.value = 3200;
      src.connect(hp); hp.connect(lp); lp.connect(off.destination); src.start();
      return off.startRendering();
    }).then(function (rendered) {
      var e = envelopeOf(rendered.getChannelData(0), rendered.sampleRate, WIN);
      var i, peak = 0;
      for (i = 0; i < e.length; i++) if (e[i] > peak) peak = e[i];
      var flux = new Array(e.length), fpk = 0;
      for (i = 0; i < e.length; i++) {
        flux[i] = i ? Math.max(0, e[i] - e[i - 1]) : 0;
        if (flux[i] > fpk) fpk = flux[i];
      }

      /* Where the singing starts is taken from the FIRST STRONG ONSET, not
         from a loudness threshold that has to hold.

         The threshold version was fragile in a way that only showed up when
         the same method was written twice: measured on the same file, one
         implementation said the singing began at 3.5s and the other at
         9.47s, because a couple of frames inside the first second dip below
         the floor and the hold test fails. Six seconds of error puts every
         word in the wrong place. The two implementations agreed on the first
         onset to within 10ms (3.51 and 3.52), so that is what is used.

         A quiet count-in does not register: this file has one from 1.25s to
         2.75s and it sits far below the onset threshold. */
      var first = 0;
      for (i = 1; i < flux.length - 1; i++) {
        if (flux[i] > fpk * 0.10 && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1]) {
          first = i; break;
        }
      }
      var last = e.length - 1;
      while (last > 0 && e[last] < peak * 0.12) last--;
      /* Keep the onsets. The verse period places the words roughly; these
         put each one exactly on a sung syllable. */
      var ons = [], t;
      for (i = 1; i < flux.length - 1; i++) {
        if (flux[i] > fpk * 0.10 && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1]) {
          t = i * WIN;
          if (!ons.length || t - ons[ons.length - 1] > 0.12) ons.push(t);
        }
      }
      return { dur: dur, first: first * WIN, last: last * WIN,
               verse: versePeriod(flux, WIN), onsets: ons };
    }).catch(function () { return null; });
  }

  /* Absolute start time for every cue, laid out on the MEASURED verse.

     Everything before this assumed a tempo and then drifted. This asks the
     file how long a verse is and places the words on that, so a recording
     that runs slightly fast or slow is followed rather than guessed at.

     Each song says how its verse is divided (`lines`), and how many points
     fall on each line. Where the whole song is one verse repeated - Head,
     Shoulders is - the number of verses is derived from the recording too,
     and the cue list is rebuilt to match. That is what was wrong there: the
     file has EIGHT verses and the list had six, so nothing could line up. */
  /* ---- recordings we have actually transcribed -------------------------
     Guessing where the singing starts from the audio alone was wrong in one
     specific, repeatable way: a recording opens with an instrumental intro,
     and the first NOTE is not the first WORD. On the Wheels on the Bus file
     the first note is at 3.5s and the first word at 8.32s, so every verse
     fired 4.8 seconds early - which is what "you are still too early on the
     wipers" was, all along. Not drift, a constant offset.

     So this file was run through speech recognition with word-level
     timestamps, and these are the times it actually sings:

        the wheels on the bus ...  8.32
        round and round ...       11.82
        the wheels ... town       14.28
        the wipers ...            19.82
        the horn ...              30.54
        the doors ...             41.78
        the mommy ...             75.26      (8.32 + 6 x 11.157)

     A straight line through the first and last verse fits every measured
     verse to within 0.35s, so the whole song is first + n * 11.157 with the
     three lines at 0, 0.30 and 0.53 of a verse.

     Matched on duration because that is what identifies a recording without
     reading its bytes. Anything else falls back to measurement, and a
     parent's own taps beat both. */
  var KNOWN = [
    { song: "bus", dur: 91.12, tol: 0.4,
      first: 8.32, verse: 11.157, verses: 7, offsets: [0, 0.30, 0.53],
      note: "Singing Bell, vocals by Sonia Ter Hovanessian" },

    /* Head, Shoulders, Knees and Toes, transcribed the same way. The earlier
       guess was 8 verses of 13.09s starting at 6.85 and it was, as reported,
       way off. The recording is SIX verses of 17.468s and the first word is
       at 8.74 - the gap before it is introduction again.

         head 8.74  shoulders 10.14  knees 10.72  toes 11.10 ...
         second line from 12.82
         and eyes 17.68  and ears 18.76  and mouth 19.74  and nose 20.78
         fourth line from 21.56

       Verse six works out at 96.08 and the transcript hears "head" at 96.08.
       Every cue below lands within 150ms of a sung word, most of them exact. */
    { song: "body", dur: 120.03, tol: 0.5,
      first: 8.74, verse: 17.468, verses: 6,
      offsets: [0.0, 0.0847, 0.1231, 0.1431, 0.1654, 0.2078, 0.2336, 0.3183, 0.3567, 0.3767, 0.399, 0.4414, 0.5118, 0.5736, 0.6297, 0.6893, 0.7339, 0.8186, 0.857, 0.877, 0.8994, 0.9417],
      note: "Singing Bell, vocals by Sonia Ter Hovanessian" }
  ];

  function knownFor(sg, m) {
    if (!m || !m.dur) return null;
    for (var i = 0; i < KNOWN.length; i++) {
      var k = KNOWN[i];
      if (k.song === sg.id && Math.abs(k.dur - m.dur) <= k.tol) return k;
    }
    return null;
  }

  /* Taps a parent recorded beat any measurement, so they win outright. */
  function savedMarks(id) {
    try {
      var raw = localStorage.getItem("playtime.marks." + id);
      var a = raw ? JSON.parse(raw) : null;
      return (a && a.length >= 2) ? a : null;
    } catch (e) { return null; }
  }

  function planSong(sg, m) {
    var i, t = [], n;
    var marks = savedMarks(sg.id);

    /* A transcribed recording beats any measurement; only the parent's own
       taps beat it. */
    if (!marks) {
      var K = knownFor(sg, m);
      if (K) {
        if (sg.rebuild) sg.cues = sg.rebuild(K.verses);
        n = sg.cues.length;
        var per = K.offsets.length;
        for (i = 0; i < n; i++)
          t.push(K.first + Math.floor(i / per) * K.verse + K.offsets[i % per] * K.verse);
        return t;
      }
    }
    if (marks) {
      var per = sg.offsets ? sg.offsets.length : 1;
      var gaps = [], k;
      for (k = 1; k < marks.length; k++) gaps.push(marks[k] - marks[k - 1]);
      gaps.sort(function (a, b) { return a - b; });
      var P = gaps[Math.floor(gaps.length / 2)] || (m && m.verse) || 10;
      if (sg.rebuild) sg.cues = sg.rebuild(marks.length);
      n = sg.cues.length;
      for (i = 0; i < n; i++) {
        var v = Math.floor(i / per);
        var start = v < marks.length ? marks[v]
                                     : marks[marks.length - 1] + (v - marks.length + 1) * P;
        t.push(start + (sg.offsets ? sg.offsets[i % per] : 0) * P);
      }
      return t;
    }
    var ok = m && m.verse > 2 && sg.offsets &&
             (m.last - m.first) > m.verse * 0.8;
    if (ok) {
      var P = m.verse;
      var per = sg.offsets.length;
      if (sg.rebuild) {
        var want = Math.max(1, Math.round((m.last - m.first) / P));
        sg.cues = sg.rebuild(want);
      }
      n = sg.cues.length;
      for (i = 0; i < n; i++)
        t.push(m.first + Math.floor(i / per) * P + sg.offsets[i % per] * P);

      /* Snap each word onto the nearest syllable actually sung, within a
         third of a second. The verse period alone leaves a little error that
         accumulates - measured against the real recording it reached 329ms
         by the last verse, which is what "it trails as it goes on" was.
         Snapping takes the mean error from 80ms to 13ms and puts 23 of the
         24 lines inside 100ms. A cue with no onset near it is left where the
         verse puts it, which is right for the last line as a song fades. */
      var ons = m.onsets;
      if (ons && ons.length > 8) {
        var TOL = 0.3, j = 0;
        for (i = 0; i < n; i++) {
          while (j + 1 < ons.length && ons[j + 1] < t[i] - TOL) j++;
          var bestD = TOL, bestT = null, k;
          for (k = j; k < ons.length && ons[k] <= t[i] + TOL; k++) {
            var d = Math.abs(ons[k] - t[i]);
            if (d < bestD) { bestD = d; bestT = ons[k]; }
          }
          if (bestT !== null) t[i] = bestT;
        }
      }
      return t;
    }
    n = sg.cues.length;
    var w = [], total = 0;
    for (i = 0; i < n; i++) { w.push(Math.max(6, sg.cues[i].say.length)); total += w[i]; }
    var first = m ? m.first : 0;
    var span  = m ? Math.max(1, m.last - m.first) : 1;
    var acc = 0;
    for (i = 0; i < n; i++) { t.push(first + span * acc / total); acc += w[i]; }
    return t;
  }

  function loadTracks() {
    if (!window.Store || !window.Store.getSong) return;
    SONGS.forEach(function (sg) {
      window.Store.getSong(sg.id).then(function (blob) {
        if (!blob) return;
        try {
          var u = URL.createObjectURL(blob);
          URLS.push(u);
          var el = new Audio(u);
          el.preload = "auto";
          TRACK[sg.id] = el;
        } catch (e) {}
        analyse(blob).then(function (m) {
          MEASURE[sg.id] = m;
          TIMES[sg.id] = planSong(sg, m);
          /* Left deliberately: without a way to see what the file was
             measured as, a sync complaint is unguessable from the outside. */
          try { (window.__rh = window.__rh || {})[sg.id] =
                { measured: m, times: TIMES[sg.id], cues: sg.cues.length }; } catch (e) {}
        });
      });
    });
  }

  /* The picture follows the measured cue times, not an even split. */
  function startTrack(sg, el) {
    var n = sg.cues.length;
    audio = el;
    try { el.currentTime = 0; } catch (e) {}
    var p = el.play();
    if (p && p.catch) p.catch(function () {});

    var last = -1;
    tick = setInterval(function () {
      var d = el.duration;
      if (!d || !isFinite(d) || d <= 0) return;
      var t = el.currentTime, times = TIMES[sg.id], i;
      if (times && times.length === n) {
        i = 0;
        while (i + 1 < n && times[i + 1] <= t) i++;
      } else {
        i = Math.min(n - 1, Math.floor(t / d * n));   /* nothing measured yet */
      }
      if (i !== last) {
        last = i; cueIx = i;
        var cue = sg.cues[i];
        (APPLY[sg.id] || function () {})(screen, cue);
        showLine(cue.say);
      }
    }, 100);
    el.onended = function () { toPicker(); };
  }

  /* a tap anywhere skips to the next verse (bus) or the next line */
  function skip() {
    if (!song) return;
    var step = (song.id === "bus") ? 3 : 1;
    var next = Math.min(song.cues.length, (Math.floor(cueIx / step) + 1) * step);
    if (audio) {
      var d = audio.duration;
      if (d && isFinite(d)) {
        if (next >= song.cues.length) { toPicker(); return; }
        var times = TIMES[song.id];
        var to = (times && times[next] != null)
                 ? times[next]
                 : next / song.cues.length * d;
        try { audio.currentTime = Math.max(0, Math.min(d - 0.2, to)); } catch (e) {}
      }
      return;
    }
    clearTimers();
    if (window.Sound && window.Sound.hush) window.Sound.hush();
    cueIx = next;
    runCue();
  }

  /* =======================================================================
     SCREENS
     ===================================================================== */
  /* Each card is a drawn illustration of the song, cut from one generated
     sheet into songs/cards/<id>.webp. The SVG doodles that were here before
     looked like clip art next to the rest of the app. */
  function cardArt(id) {
    return '<img src="songs/cards/' + id + '.webp' + v() + '" alt="" draggable="false">';
  }

  function toPicker() {
    stopDoors();
    clearTimers();
    stopTrack();
    if (window.Sound && window.Sound.hush) window.Sound.hush();
    song = null; cueIx = 0;
    wrap.innerHTML = "";
    screen = document.createElement("div");
    screen.className = "rh-pick";
    SONGS.forEach(function (sg) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "rh-card";
      b.setAttribute("aria-label", sg.title);
      b.innerHTML = cardArt(sg.id) + "<span>" + sg.title + "</span>";
      b.addEventListener("pointerdown", function (e) {
        e.stopPropagation();
        /* No spoken title. It landed on top of the opening bars of the
           recording and read as a voice-over before the song. */
        if (window.Sound && window.Sound.hush) window.Sound.hush();
        play(sg);
      });
      b.addEventListener("click", function (e) { e.preventDefault(); });
      screen.appendChild(b);
    });
    wrap.appendChild(screen);
  }

  function play(sg) {
    clearTimers();
    stopTrack();
    song = sg; cueIx = 0;
    wrap.innerHTML = "";
    screen = document.createElement("div");
    screen.className = "rh-play";
    if (sg.bg) screen.style.background = sg.bg;
    screen.innerHTML = SCENE[sg.id]() + '<div class="rh-scrim"></div>' +
                   '<p class="rh-line"></p>';
    var back = document.createElement("button");
    back.type = "button";
    back.className = "rh-back";
    back.textContent = "Songs";
    back.style.left = "auto";
    back.style.right = "calc(env(safe-area-inset-right) + 16px)";
    back.style.transform = "none";
    back.addEventListener("pointerdown", function (e) { e.stopPropagation(); toPicker(); });
    screen.appendChild(back);
    screen.addEventListener("pointerdown", skip);
    wrap.appendChild(screen);
    if (AFTER[sg.id]) AFTER[sg.id](screen);

    var el = TRACK[sg.id];
    if (el) {
      /* start it inside this gesture, then let the clock drive the picture */
      startTrack(sg, el);
      return;
    }
    /* let the picture paint before the first word, or the first animation
       is applied to a tree that is not laid out yet and does not run */
    timer = setTimeout(runCue, 420);
  }

  /* =======================================================================
     LIFECYCLE
     ===================================================================== */
  function start(h) {
    host = h; stage = h.stage;
    styleEl = document.createElement("style");
    styleEl.id = "rh-style";
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);

    wrap = document.createElement("div");
    wrap.className = "rh-wrap";
    stage.appendChild(wrap);
    toPicker();

    /* Pull any recordings the parent has put on this device BEFORE a card is
       tapped. iOS will only start audio inside the gesture that asked for it,
       and an IndexedDB read is async - read it later and the play() call is
       no longer "in" the tap, and nothing sounds. */
    loadTracks();
  }

  function stop() {
    stopDoors();
    clearTimers();
    stopTrack();
    URLS.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    URLS = []; TRACK = {};
    if (window.Sound && window.Sound.hush) window.Sound.hush();
    song = null; cueIx = 0; screen = null;
    if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    styleEl = null;
    if (stage) stage.innerHTML = "";
    wrap = null;
  }

  return { id: "rhymes", start: start, stop: stop, resize: function () {} };
})();
