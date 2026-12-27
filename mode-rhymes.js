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

  function busVerse(a, b, c, act, who) {
    return [
      { say: a, act: act, who: who },
      { say: b, act: act, who: who },
      { say: c, act: act, who: who }
    ];
  }

  var WHEELS = {
    id: "bus",
    title: "The Wheels on the Bus",
    bg: "linear-gradient(180deg,#8fd3f0 0 64%,#79c268 64% 100%)",
    cues: [].concat(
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
      busVerse("The mommy on the bus says I love you",
               "I love you, I love you",
               "The mommy on the bus says I love you, all through the town",
               "love", "mom"),
      [ { say: "The daddy on the bus says I love you", act: "love", who: "dad" },
        { say: "I love you, I love you", act: "love", who: "dad" },
        { say: "The daddy on the bus says I love you, all through the town",
          act: "love", who: "dad" } ],
      [ { say: "The people on the bus go up and down", act: "bob",
          who: "grandpa abuela lauren oma" },
        { say: "Up and down, up and down", act: "bob",
          who: "grandpa abuela lauren oma" },
        { say: "Grandpa, Abuela, Aunt Lauren and Oma, all through the town",
          act: "bob", who: "grandpa abuela lauren oma" } ],
      [ { say: "The doggies on the bus go woof woof woof", act: "dogs", who: "indie harlow" },
        { say: "Woof woof woof, woof woof woof", act: "dogs", who: "indie harlow" },
        { say: "Indie and Harlow go woof woof woof, all through the town",
          act: "dogs", who: "indie harlow" } ],
      [ { say: "The baby on the bus says wah wah wah", act: "baby", who: "sabrina" },
        { say: "Wah wah wah, wah wah wah", act: "baby", who: "sabrina" },
        { say: "Sabrina on the bus says wah wah wah, all through the town",
          act: "baby", who: "sabrina" } ]
    )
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
    ]
  };

  /* ---- 3. Head, Shoulders, Knees and Toes -----------------------------
     One word per cue, so the highlight lands exactly on the word. That is
     also how a grown-up does it with her: slowly, pointing. */
  function part(w) { return { say: w, act: "point", who: w.toLowerCase() }; }

  var BODY = {
    id: "body",
    title: "Head, Shoulders, Knees and Toes",
    bg: "#f7efe2",
    cues: [
      part("Head"), part("Shoulders"), part("Knees"), part("Toes"),
      part("Knees"), part("Toes"),
      part("Head"), part("Shoulders"), part("Knees"), part("Toes"),
      part("Knees"), part("Toes"),
      part("Eye"), part("Ear"), part("Mouth"), part("Nose"),
      { say: "Head, shoulders, knees and toes, knees and toes", act: "all" },
      { say: "Let's sing it again!", act: "all" },
      part("Head"), part("Shoulders"), part("Knees"), part("Toes"),
      part("Knees"), part("Toes"),
      part("Eye"), part("Ear"), part("Mouth"), part("Nose"),
      { say: "The end!", act: "all" }
    ]
  };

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
    '.rh-part{opacity:0;transition:opacity .18s;}',
    '.rh-part.on{opacity:1;animation:rh-ring .72s ease-out infinite;}',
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
    var b = '<div class="rh-bus"><img class="rh-busimg" src="songs/bus.webp' + v() +
            '" alt="" draggable="false">';
    /* back to front, then the driver */
    for (i = 0; i < BUS_SEATS.length && i < BUS.windows.length; i++)
      b += seatBox(BUS_SEATS[i].join(" "), BUS.windows[i], BUS_SEATS[i],
                   BUS_SEATS[i].length > 1);
    b += seatBox(BUS_DRIVER, BUS.screen, [BUS_DRIVER]);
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

  /* a plain front-facing child, drawn so each named part has a ring of its own */
  function bodyScene() {
    var s = '<svg class="rh-stage" viewBox="0 0 400 280" preserveAspectRatio="xMidYMid meet">';
    s += '<rect width="400" height="280" fill="#f7efe2"/>';
    s += '<g transform="translate(0,20)">';
    s += '<ellipse cx="200" cy="228" rx="74" ry="9" fill="#e0d2bd"/>';
    /* legs, arms, body */
    s += '<g stroke="#f0c9a4" stroke-width="15" stroke-linecap="round" fill="none">' +
         '<path d="M186 160 V200"/><path d="M214 160 V200"/>' +
         '<path d="M166 108 L140 142"/><path d="M234 108 L260 142"/></g>';
    s += '<rect x="166" y="96" width="68" height="70" rx="20" fill="#7fc4ef"/>';
    /* feet */
    s += '<ellipse cx="183" cy="205" rx="15" ry="9" fill="#e86ba4"/>';
    s += '<ellipse cx="217" cy="205" rx="15" ry="9" fill="#e86ba4"/>';
    /* hands */
    s += '<circle cx="136" cy="147" r="9" fill="#f0c9a4"/><circle cx="264" cy="147" r="9" fill="#f0c9a4"/>';
    /* head */
    s += '<circle cx="200" cy="64" r="38" fill="#f7d9b8"/>';
    s += '<path d="M163 56 q6 -32 37 -32 q31 0 37 32 q-14 -14 -37 -14 q-23 0 -37 14 Z" fill="#8a5a3b"/>';
    s += '<ellipse cx="161" cy="68" rx="7" ry="10" fill="#f0c9a4"/>';
    s += '<ellipse cx="239" cy="68" rx="7" ry="10" fill="#f0c9a4"/>';
    s += '<circle cx="187" cy="62" r="4.6" fill="#2a2f36"/><circle cx="213" cy="62" r="4.6" fill="#2a2f36"/>';
    s += '<ellipse cx="200" cy="74" rx="4" ry="3" fill="#e0a88a"/>';
    s += '<path d="M189 84 q11 10 22 0" stroke="#c0705c" stroke-width="3.4" fill="none" stroke-linecap="round"/>';

    /* highlight rings, one per sung word */
    function ring(who, cx, cy, rx, ry) {
      return '<ellipse class="rh-part" data-part="' + who + '" cx="' + cx + '" cy="' + cy +
             '" rx="' + rx + '" ry="' + ry + '" fill="none" stroke="#ff5f8d" stroke-width="6" ' +
             'style="transform-box:fill-box;transform-origin:center"/>';
    }
    s += ring("head", 200, 62, 44, 44);
    s += ring("shoulders", 200, 104, 48, 16);
    s += ring("knees", 200, 178, 34, 16);
    s += ring("toes", 200, 205, 42, 14);
    s += ring("eye", 200, 62, 34, 14);
    s += ring("ear", 200, 68, 50, 16);
    s += ring("mouth", 200, 84, 20, 10);
    s += ring("nose", 200, 74, 13, 9);
    s += '</g></svg>';
    return s;
  }

  var SCENE = { bus: busScene, spider: spiderScene, body: bodyScene };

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
      });
    });
  }

  /* With a real recording there is one continuous file and no cue list to
     follow, so the picture is spread evenly across the verses. These rhymes
     repeat a verse of near-identical length, so even division lands close;
     a tap nudges it along if it drifts. */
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
      var i = Math.min(n - 1, Math.floor(el.currentTime / d * n));
      if (i !== last) {
        last = i; cueIx = i;
        var cue = sg.cues[i];
        (APPLY[sg.id] || function () {})(screen, cue);
        showLine(cue.say);
      }
    }, 120);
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
        try { audio.currentTime = next / song.cues.length * d; } catch (e) {}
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
        if (window.Sound) window.Sound.say(sg.title);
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
