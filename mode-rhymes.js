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

  function v() { return (window.CONFIG && window.CONFIG.assetVersion) || ""; }

  /* =======================================================================
     THE SONGS
     ===================================================================== */

  /* ---- 1. The Wheels on the Bus ---------------------------------------
     Every verse names someone she actually knows; the window with that
     person in it is the one that moves. */
  var BUS_SEATS = [
    { id: "dad",     name: "Dad" },
    { id: "grandpa", name: "Grandpa" },
    { id: "abuela",  name: "Abuela" },
    { id: "lauren",  name: "Aunt Lauren" },
    { id: "oma",     name: "Oma" },
    { id: "sabrina", name: "Sabrina" }
  ];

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
      [ { say: "The doggies on the bus go woof woof woof", act: "dogs", who: "dogs" },
        { say: "Woof woof woof, woof woof woof", act: "dogs", who: "dogs" },
        { say: "Indie and Harlow go woof woof woof, all through the town",
          act: "dogs", who: "dogs" } ],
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
      'justify-content:center;gap:clamp(12px,2.4vw,28px);padding:120px 4vw 5vh;',
      'box-sizing:border-box;background:linear-gradient(170deg,#2b3566,#55407a);}',
    '.rh-card{flex:1 1 0;max-width:420px;height:100%;max-height:560px;border:0;',
      'border-radius:clamp(16px,2.6vw,28px);background:#fdfbf6;cursor:pointer;',
      'display:flex;flex-direction:column;align-items:center;justify-content:center;',
      'gap:clamp(8px,1.4vw,18px);padding:clamp(10px,2vw,24px);',
      'box-shadow:0 14px 34px rgba(8,12,26,.42);touch-action:manipulation;',
      '-webkit-tap-highlight-color:transparent;}',
    '.rh-card:active{transform:scale(.97);}',
    '.rh-card svg{width:82%;height:auto;max-height:62%;}',
    '.rh-card span{font:800 clamp(15px,2.1vw,25px)/1.2 ui-rounded,"SF Pro Rounded",',
      'system-ui,sans-serif;color:#23304f;text-align:center;}',

    /* ---- player ---- */
    '.rh-play{position:absolute;inset:0;',
      'background:linear-gradient(180deg,#8fd3f0 0 64%,#79c268 64% 100%);}',
    '.rh-play svg.rh-stage{position:absolute;inset:0;width:100%;height:100%;}',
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

    /* ---- bus ---- */
    '.rh-wheel{transform-box:fill-box;transform-origin:center;',
      'animation:rh-spin 1.5s linear infinite;}',
    '.rh-wheel.fast{animation-duration:.5s;}',
    '@keyframes rh-spin{to{transform:rotate(360deg)}}',
    '.rh-bus{transform-box:fill-box;transform-origin:50% 100%;',
      'animation:rh-bump 1.1s ease-in-out infinite;}',
    '@keyframes rh-bump{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.1%)}}',
    '.rh-bus.hop{animation:rh-hop .5s ease-in-out infinite;}',
    '@keyframes rh-hop{0%,100%{transform:translateY(0)}40%{transform:translateY(-3.4%)}}',
    '.rh-wiper{transform-box:fill-box;transform-origin:50% 100%;opacity:0;}',
    '.rh-wiper.on{opacity:1;animation:rh-wipe .72s ease-in-out infinite;}',
    '@keyframes rh-wipe{0%,100%{transform:rotate(-34deg)}50%{transform:rotate(34deg)}}',
    '.rh-horn{opacity:0;}',
    '.rh-horn.on{animation:rh-flash .42s steps(1) infinite;}',
    '@keyframes rh-flash{0%,49%{opacity:1}50%,100%{opacity:0}}',
    '.rh-seat{transform-box:fill-box;transform-origin:center;transition:opacity .3s;}',
    '.rh-seat.dim{opacity:.45;}',
    '.rh-seat.bob{animation:rh-bob .86s ease-in-out infinite;}',
    '@keyframes rh-bob{0%,100%{transform:translateY(4%)}50%{transform:translateY(-6%)}}',
    '.rh-seat.pulse{animation:rh-pulse .9s ease-in-out infinite;}',
    '@keyframes rh-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.09)}}',
    '.rh-seat.rock{animation:rh-rock 1.1s ease-in-out infinite;}',
    '@keyframes rh-rock{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}',
    '.rh-heart{opacity:0;transition:opacity .25s;}',
    '.rh-heart.on{opacity:1;animation:rh-float 1.5s ease-out infinite;}',
    '@keyframes rh-float{0%{opacity:0;transform:translateY(0) scale(.6)}',
      '25%{opacity:1}100%{opacity:0;transform:translateY(-42px) scale(1.2)}}',
    '.rh-scroll{animation:rh-scroll 9s linear infinite;}',
    '@keyframes rh-scroll{to{transform:translateX(-50%)}}',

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

  function seatSvg(seat, x, y, w, h) {
    var id = "clip-" + seat.id;
    return '<g class="rh-seat" data-who="' + seat.id + '">' +
      '<clipPath id="' + id + '"><rect x="' + x + '" y="' + y + '" width="' + w +
        '" height="' + h + '" rx="6"/></clipPath>' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
        '" rx="6" fill="#bfe6fa"/>' +
      '<image href="' + FACE + seat.id + '.webp' + v() + '" x="' + x + '" y="' + y +
        '" width="' + w + '" height="' + h + '" preserveAspectRatio="xMidYMin slice" ' +
        'clip-path="url(#' + id + ')"/>' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
        '" rx="6" fill="none" stroke="#f2ead6" stroke-width="2.6"/>' +
      '</g>';
  }

  /* A wheel that turns about its OWN centre.
     transform-origin in px on an SVG child is measured in CSS pixels of the
     rendered box, not in viewBox units, so "transform-origin:96px 186px"
     put the pivot somewhere off in the corner once the SVG was scaled up and
     the wheel swung round the screen like a hammer throw. transform-box:
     fill-box makes the element's own bounding box the coordinate system, and
     then "center" means the middle of the wheel at any scale. */
  function wheel(cx, cy, r) {
    var bolts = "", i, a;
    for (i = 0; i < 5; i++) {
      a = i * 72 * Math.PI / 180;
      bolts += '<circle cx="' + (cx + Math.cos(a) * r * 0.3).toFixed(1) +
               '" cy="' + (cy + Math.sin(a) * r * 0.3).toFixed(1) +
               '" r="' + (r * 0.09).toFixed(1) + '" fill="#8f9aa6"/>';
    }
    return '<g class="rh-wheel">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#2a2f36"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.78).toFixed(1) +
        '" fill="none" stroke="#3f4752" stroke-width="' + (r * 0.14).toFixed(1) + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.5).toFixed(1) + '" fill="#e4e9ee"/>' +
      bolts +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.14).toFixed(1) + '" fill="#8f9aa6"/>' +
      '</g>';
  }

  function busScene() {
    /* 400x280 is almost exactly an iPad's aspect, so "meet" letterboxes by a
       few pixels at most and nothing is ever cropped away. .rh-play carries a
       matching gradient so the letterbox, where there is one, is invisible. */
    var s = '<svg class="rh-stage" viewBox="0 0 400 280" preserveAspectRatio="xMidYMid meet">';
    s += '<defs><linearGradient id="rh-sky" x1="0" y1="0" x2="0" y2="1">' +
         '<stop offset="0" stop-color="#8fd3f0"/><stop offset="1" stop-color="#dff1fa"/>' +
         '</linearGradient></defs>';
    s += '<rect width="400" height="280" fill="url(#rh-sky)"/>';
    s += '<g fill="#ffffff" opacity=".85">' +
         '<ellipse cx="78" cy="42" rx="34" ry="16"/><ellipse cx="104" cy="34" rx="24" ry="18"/>' +
         '<ellipse cx="300" cy="30" rx="28" ry="13"/><ellipse cx="322" cy="24" rx="20" ry="14"/></g>';

    /* scenery that slides past, drawn twice so the loop is seamless */
    var strip = "";
    for (var i = 0; i < 8; i++) {
      var x = i * 50;
      strip += '<circle cx="' + (x + 12) + '" cy="162" r="16" fill="#4fa649"/>' +
               '<rect x="' + (x + 9) + '" y="162" width="6" height="18" fill="#8a6239"/>' +
               '<rect x="' + (x + 30) + '" y="148" width="16" height="32" rx="2" fill="#e8d9c0"/>' +
               '<path d="M' + (x + 27) + ' 148 l11 -9 l11 9 Z" fill="#c0705c"/>';
    }
    s += '<g class="rh-scroll"><g>' + strip + '</g>' +
         '<g transform="translate(400,0)">' + strip + '</g></g>';

    s += '<rect x="0" y="180" width="400" height="100" fill="#79c268"/>';
    s += '<rect x="0" y="196" width="400" height="46" fill="#5c646d"/>';
    var dash = "";
    for (var k = 0; k < 14; k++)
      dash += '<rect x="' + (k * 30) + '" y="217" width="16" height="4" rx="2" fill="#f3f0e4"/>';
    s += '<g class="rh-scroll">' + dash + '</g>';

    /* ---- the bus ---- */
    s += '<g class="rh-bus">';
    s += wheel(84, 204, 19);
    s += wheel(322, 204, 19);
    s += '<rect x="20" y="92" width="360" height="104" rx="15" fill="#ffd34a"/>';
    s += '<rect x="20" y="166" width="360" height="30" rx="10" fill="#f0a81f"/>';
    s += '<rect x="24" y="158" width="352" height="6" rx="3" fill="#c98a13" opacity=".55"/>';
    /* the door she will want to point at */
    s += '<rect x="292" y="100" width="26" height="94" rx="5" fill="#ffe9a3" stroke="#c98a13" stroke-width="2.4"/>';
    s += '<rect x="304" y="100" width="2.4" height="94" fill="#c98a13" opacity=".7"/>';
    s += '<rect x="296" y="106" width="18" height="34" rx="3" fill="#bfe6fa"/>';
    s += '<rect x="20" y="92" width="360" height="104" rx="15" fill="none" stroke="#c98a13" stroke-width="3"/>';

    /* the dogs get the big back window */
    s += '<g class="rh-seat" data-who="dogs">' +
         '<clipPath id="clip-dogs"><rect x="30" y="104" width="62" height="46" rx="6"/></clipPath>' +
         '<rect x="30" y="104" width="62" height="46" rx="6" fill="#bfe6fa"/>' +
         '<image href="' + FACE + 'indie.webp' + v() + '" x="30" y="104" width="31" height="46" ' +
            'preserveAspectRatio="xMidYMid slice" clip-path="url(#clip-dogs)"/>' +
         '<image href="' + FACE + 'harlow.webp' + v() + '" x="61" y="104" width="31" height="46" ' +
            'preserveAspectRatio="xMidYMid slice" clip-path="url(#clip-dogs)"/>' +
         '<rect x="30" y="104" width="62" height="46" rx="6" fill="none" stroke="#f2ead6" stroke-width="2.6"/>' +
         '</g>';

    /* six passengers, back to front */
    var bx = 100;
    for (var j = BUS_SEATS.length - 1; j >= 0; j--) {
      s += seatSvg(BUS_SEATS[j], bx, 104, 26, 46);
      bx += 32;
    }
    /* Mom is driving */
    s += seatSvg({ id: "mom" }, 326, 100, 46, 52);

    /* wipers across the bottom of the windscreen */
    s += '<g class="rh-wiper"><rect x="334" y="130" width="2.6" height="24" rx="1.3" fill="#3b4250"/></g>';
    s += '<g class="rh-wiper"><rect x="356" y="130" width="2.6" height="24" rx="1.3" fill="#3b4250"/></g>';

    /* headlight + horn flash */
    s += '<g class="rh-horn"><circle cx="374" cy="180" r="16" fill="#fff7cc" opacity=".85"/>' +
         '<circle cx="374" cy="180" r="26" fill="#fff7cc" opacity=".35"/></g>';
    s += '<circle cx="374" cy="180" r="7" fill="#fff3bb" stroke="#c98a13" stroke-width="2"/>';

    /* hearts float up out of the roof */
    s += '<g class="rh-heart"><path d="M196 84 q-9 -11 -17 -3 q-7 7 1 15 l16 16 l16 -16 q8 -8 1 -15 q-8 -8 -17 3 Z" fill="#f2778f"/></g>';
    s += '</g></svg>';
    return s;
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
      var id = g.getAttribute("data-who");
      var on = who.indexOf(" " + id + " ") >= 0;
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

  /* a tap anywhere skips to the next verse (bus) or the next line */
  function skip() {
    if (!song) return;
    clearTimers();
    if (window.Sound && window.Sound.hush) window.Sound.hush();
    var step = (song.id === "bus") ? 3 : 1;
    cueIx = Math.min(song.cues.length, (Math.floor(cueIx / step) + 1) * step);
    runCue();
  }

  /* =======================================================================
     SCREENS
     ===================================================================== */
  function cardArt(id) {
    if (id === "bus") {
      return '<svg viewBox="0 0 120 80" aria-hidden="true">' +
        '<rect x="6" y="16" width="108" height="42" rx="8" fill="#ffd34a" stroke="#c98a13" stroke-width="3"/>' +
        '<g fill="#bfe6fa"><rect x="14" y="23" width="18" height="16" rx="3"/>' +
        '<rect x="36" y="23" width="18" height="16" rx="3"/><rect x="58" y="23" width="18" height="16" rx="3"/>' +
        '<rect x="82" y="23" width="24" height="16" rx="3"/></g>' +
        '<circle cx="30" cy="60" r="10" fill="#2a2f36"/><circle cx="30" cy="60" r="4" fill="#cfd6de"/>' +
        '<circle cx="92" cy="60" r="10" fill="#2a2f36"/><circle cx="92" cy="60" r="4" fill="#cfd6de"/></svg>';
    }
    if (id === "spider") {
      return '<svg viewBox="0 0 120 80" aria-hidden="true">' +
        '<path d="M60 4 V26" stroke="#2a2f36" stroke-width="2.4"/>' +
        '<g stroke="#2a2f36" stroke-width="3.4" fill="none" stroke-linecap="round">' +
        '<path d="M48 44 l-16 -10"/><path d="M48 50 l-18 2"/><path d="M48 56 l-15 12"/>' +
        '<path d="M72 44 l16 -10"/><path d="M72 50 l18 2"/><path d="M72 56 l15 12"/></g>' +
        '<ellipse cx="60" cy="52" rx="15" ry="13" fill="#4b3a2f"/>' +
        '<circle cx="60" cy="36" r="10" fill="#5c4738"/>' +
        '<circle cx="56" cy="34" r="2.6" fill="#fff"/><circle cx="64" cy="34" r="2.6" fill="#fff"/></svg>';
    }
    return '<svg viewBox="0 0 120 80" aria-hidden="true">' +
      '<circle cx="60" cy="24" r="17" fill="#f7d9b8"/>' +
      '<path d="M43 18 q3 -14 17 -14 q14 0 17 14 q-7 -6 -17 -6 q-10 0 -17 6 Z" fill="#8a5a3b"/>' +
      '<circle cx="54" cy="24" r="2.4" fill="#2a2f36"/><circle cx="66" cy="24" r="2.4" fill="#2a2f36"/>' +
      '<rect x="44" y="42" width="32" height="26" rx="9" fill="#7fc4ef"/>' +
      '<g stroke="#f0c9a4" stroke-width="7" stroke-linecap="round"><path d="M44 48 L30 60"/>' +
      '<path d="M76 48 L90 60"/></g>' +
      '<ellipse cx="60" cy="40" rx="24" ry="7" fill="none" stroke="#ff5f8d" stroke-width="3.4"/></svg>';
  }

  function toPicker() {
    clearTimers();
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
  }

  function stop() {
    clearTimers();
    if (audio) { try { audio.pause(); } catch (e) {} audio = null; }
    if (window.Sound && window.Sound.hush) window.Sound.hush();
    song = null; cueIx = 0; screen = null;
    if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    styleEl = null;
    if (stage) stage.innerHTML = "";
    wrap = null;
  }

  return { id: "rhymes", start: start, stop: stop, resize: function () {} };
})();
