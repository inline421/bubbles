/* ===========================================================================
   mode-scene.js — a picture she can poke.

   A scene is a coded background plus a handful of cut-out stickers placed at
   known positions. That matters: because the app PLACES each sticker, it also
   knows exactly where each one is, so the tap target is the sticker itself.
   Nothing is measured against a flat illustration and nothing can drift.

   Tapping speaks the word and plays the thing's own sound. One utterance,
   requested synchronously in the handler - the iOS activation rule that the
   body parts taught us.
   =========================================================================== */
window.ModeScene = (function () {
  "use strict";
  var stage, wrap, labelEl, CFG, scene, items = [];

  function make(id) {
    return {
      id: "scene-" + id,
      start: function (host) { start(host, id); },
      stop: stop,
      resize: function () {}
    };
  }


  /* ---- scenery ------------------------------------------------------------
     Flat shapes drawn behind the stickers: a tree for the monkey to sit in, a
     pond for the elephant to drink from, a road for the cars. They are not
     tappable and carry no words - they exist so the picture reads as a place
     rather than as objects on a coloured band.

     Each is drawn in its own 0-100 box and placed by percentage, exactly like
     a sticker, so it scales with the scene. */
  var DECOR = {
    cloud: function () {
      return '<svg viewBox="0 0 100 52" aria-hidden="true">' +
        '<g fill="#ffffff" opacity=".92">' +
        '<circle cx="28" cy="30" r="18"/><circle cx="50" cy="22" r="22"/>' +
        '<circle cx="72" cy="31" r="17"/><rect x="26" y="30" width="48" height="20" rx="10"/>' +
        '</g></svg>';
    },
    tree: function () {                       /* canopy with a sturdy trunk */
      return '<svg viewBox="0 0 100 150" aria-hidden="true">' +
        '<path d="M44 150 V72 q-10 -4 -8 -16 h28 q2 12 -8 16 v78 Z" fill="#8a6239"/>' +
        '<path d="M50 74 q-14 -6 -12 -20" stroke="#8a6239" stroke-width="7" fill="none" stroke-linecap="round"/>' +
        '<path d="M50 80 q16 -8 14 -24" stroke="#8a6239" stroke-width="6" fill="none" stroke-linecap="round"/>' +
        '<g fill="#3f8f3c">' +
        '<circle cx="50" cy="30" r="28"/><circle cx="24" cy="46" r="21"/>' +
        '<circle cx="76" cy="46" r="21"/><circle cx="38" cy="56" r="17"/>' +
        '<circle cx="62" cy="56" r="17"/></g>' +
        '<g fill="#4fa649" opacity=".85">' +
        '<circle cx="42" cy="24" r="15"/><circle cx="66" cy="38" r="12"/></g></svg>';
    },
    palm: function () {
      return '<svg viewBox="0 0 100 150" aria-hidden="true">' +
        '<path d="M46 150 q-4 -60 6 -96 h8 q-12 38 -6 96 Z" fill="#9a7042"/>' +
        '<g fill="#3f8f3c">' +
        '<path d="M54 52 q-30 -18 -46 -4 q18 -4 44 10 Z"/>' +
        '<path d="M56 50 q26 -22 44 -8 q-20 -2 -42 14 Z"/>' +
        '<path d="M54 48 q-16 -30 -40 -30 q20 8 36 34 Z"/>' +
        '<path d="M58 48 q16 -32 40 -28 q-22 6 -36 32 Z"/>' +
        '<path d="M56 46 q0 -30 4 -42 q6 14 2 44 Z"/></g>' +
        '<g fill="#a8621f"><circle cx="52" cy="54" r="5"/><circle cx="62" cy="56" r="4.5"/>' +
        '<circle cx="57" cy="62" r="4.5"/></g></svg>';
    },
    bush: function () {
      return '<svg viewBox="0 0 100 58" aria-hidden="true"><g fill="#3d8a3a">' +
        '<circle cx="26" cy="34" r="22"/><circle cx="52" cy="26" r="26"/>' +
        '<circle cx="76" cy="36" r="20"/><rect x="24" y="34" width="54" height="24" rx="12"/>' +
        '</g><g fill="#4fa649" opacity=".7"><circle cx="44" cy="20" r="12"/></g></svg>';
    },
    pond: function () {
      return '<svg viewBox="0 0 100 44" aria-hidden="true">' +
        '<ellipse cx="50" cy="22" rx="49" ry="21" fill="#4f9fd8"/>' +
        '<ellipse cx="50" cy="20" rx="44" ry="17" fill="#6fb8e8"/>' +
        '<path d="M18 16 q10 -4 20 0" stroke="#ffffff" stroke-width="2.6" fill="none" opacity=".6" stroke-linecap="round"/>' +
        '<path d="M56 27 q12 -4 24 0" stroke="#ffffff" stroke-width="2.4" fill="none" opacity=".45" stroke-linecap="round"/></svg>';
    },
    fence: function () {
      /* Nine pickets laid out so the LAST one ends inside the box. The old
         spacing put picket 9 at x=95.8 with a width of 6, i.e. 1.8 units
         past the right edge, so it was cut in half on screen. The rails now
         stop at the outer pickets too, instead of running off both ends. */
      var p = "", i, x, W = 6, X0 = 3, GAP = 11.0;
      for (i = 0; i < 9; i++) {
        x = X0 + i * GAP;
        p += '<path d="M' + x + ' 46 V11 l' + (W / 2) + ' -5 l' + (W / 2) +
             ' 5 V46 Z" fill="#efe9dc" stroke="#bfb49d" stroke-width="1"/>';
      }
      var L = X0, R = X0 + 8 * GAP + W;             /* outer edges of the pickets */
      return '<svg viewBox="0 0 100 50" aria-hidden="true">' +
        '<rect x="' + L + '" y="18" width="' + (R - L) + '" height="5" rx="1" fill="#e8e2d4" stroke="#bfb49d" stroke-width="1"/>' +
        '<rect x="' + L + '" y="32" width="' + (R - L) + '" height="5" rx="1" fill="#e8e2d4" stroke="#bfb49d" stroke-width="1"/>' +
        p +
        '<rect x="' + L + '" y="18" width="' + (R - L) + '" height="5" rx="1" fill="#e8e2d4" opacity=".55"/>' +
        '<rect x="' + L + '" y="32" width="' + (R - L) + '" height="5" rx="1" fill="#e8e2d4" opacity=".55"/></svg>';
    },
    seaweed: function () {
      return '<svg viewBox="0 0 100 150" aria-hidden="true"><g fill="none" stroke="#2f8f6a" stroke-linecap="round">' +
        '<path d="M34 150 q-16 -34 4 -60 q16 -22 2 -50" stroke-width="11"/>' +
        '<path d="M62 150 q14 -30 -2 -54 q-14 -22 4 -40" stroke-width="9" stroke="#3aa87e"/>' +
        '<path d="M84 150 q-10 -26 4 -46" stroke-width="7" stroke="#2f8f6a"/></g></svg>';
    },
    coral: function () {
      return '<svg viewBox="0 0 100 80" aria-hidden="true"><g fill="#e8737f">' +
        '<path d="M50 80 V44 q-14 -4 -14 -20 q10 8 14 6 V12 h8 v20 q6 4 16 -6 q0 18 -16 22 V80 Z"/></g>' +
        '<g fill="#f2939c" opacity=".8"><circle cx="30" cy="66" r="10"/><circle cx="72" cy="70" r="8"/></g></svg>';
    },
    rock: function () {
      return '<svg viewBox="0 0 100 56" aria-hidden="true">' +
        '<path d="M6 56 q4 -30 24 -38 q22 -10 38 4 q22 12 26 34 Z" fill="#8f9aa6"/>' +
        '<path d="M22 56 q6 -22 22 -28 q-6 14 -4 28 Z" fill="#a4aeb9" opacity=".8"/></svg>';
    },
    road: function () {
      return '<svg viewBox="0 0 100 11" preserveAspectRatio="none" aria-hidden="true">' +
        '<rect x="0" y="0" width="100" height="11" fill="#5c646d"/>' +
        '<rect x="0" y="0" width="100" height="1" fill="#7d8894"/>' +
        '<g fill="#f3f0e4">' +
        '<rect x="4"  y="4.6" width="9" height="1.8" rx=".9"/>' +
        '<rect x="21" y="4.6" width="9" height="1.8" rx=".9"/>' +
        '<rect x="38" y="4.6" width="9" height="1.8" rx=".9"/>' +
        '<rect x="55" y="4.6" width="9" height="1.8" rx=".9"/>' +
        '<rect x="72" y="4.6" width="9" height="1.8" rx=".9"/>' +
        '<rect x="89" y="4.6" width="9" height="1.8" rx=".9"/></g></svg>';
    },
    tracks: function () {
      var t = '';
      for (var i = 0; i < 16; i++) t += '<rect x="' + (1 + i * 6.3) + '" y="1" width="4" height="7" rx=".8" fill="#8a6239"/>';
      return '<svg viewBox="0 0 100 9" preserveAspectRatio="none" aria-hidden="true">' + t +
        '<rect x="0" y="2.4" width="100" height="1.5" fill="#b4bcc4"/>' +
        '<rect x="0" y="5.6" width="100" height="1.5" fill="#b4bcc4"/></svg>';
    },
    sea: function () {
      return '<svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">' +
        '<rect x="0" y="0" width="100" height="10" fill="#4f9fd8"/>' +
        '<g stroke="#ffffff" stroke-width="1.6" fill="none" opacity=".5" stroke-linecap="round">' +
        '<path d="M6 4 q4 -2.5 8 0 t8 0"/><path d="M40 7 q4 -2.5 8 0 t8 0"/>' +
        '<path d="M74 3.5 q4 -2.5 8 0 t8 0"/></g></svg>';
    },
    /* ---- indoor scenery (added 3.40.0) ---------------------------------
       The sky/ground gradient becomes a wall and a floor as soon as a scene
       sets `sun:false`; these pieces are what then make it read as a room
       rather than two coloured bands. */
    /* The window, the crib and the shelf each come in two halves: a back
       that sits behind the stickers and a front that sits in front of them.
       Stickers are drawn above all scenery (their z is 10 + their y, so
       that something lower on screen wins a tap), which meant the moon sat
       on top of the window bars, the teddy in front of the crib rail and
       the book over the shelf edge instead of on it. The front halves use
       a z far above any sticker so they close over the top. */
    nightwindow: function () {
      return '<svg viewBox="0 0 100 112" aria-hidden="true">' +
        '<rect x="2" y="2" width="96" height="98" rx="6" fill="#141a38"/>' +
        '<g fill="#fdf3c8">' +
        '<circle cx="26" cy="24" r="2.2"/><circle cx="64" cy="16" r="1.6"/>' +
        '<circle cx="80" cy="38" r="2"/><circle cx="42" cy="50" r="1.5"/>' +
        '<circle cx="18" cy="64" r="1.8"/><circle cx="72" cy="76" r="1.5"/>' +
        '<circle cx="34" cy="86" r="1.4"/><circle cx="56" cy="66" r="1.2"/></g></svg>';
    },
    nightframe: function () {
      return '<svg viewBox="0 0 100 112" aria-hidden="true">' +
        '<rect x="2" y="2" width="96" height="98" rx="6" fill="none" stroke="#efe8d8" stroke-width="7"/>' +
        '<rect x="46" y="2" width="8" height="98" fill="#efe8d8"/>' +
        '<rect x="2" y="47" width="96" height="8" fill="#efe8d8"/>' +
        '<rect x="0" y="99" width="100" height="10" rx="3" fill="#ded5c0"/></svg>';
    },
    window: function () {
      return '<svg viewBox="0 0 100 112" aria-hidden="true">' +
        '<rect x="2" y="2" width="96" height="98" rx="6" fill="#c3e8fb"/>' +
        '<circle cx="72" cy="26" r="11" fill="#ffe887"/>' +
        '<path d="M2 72 q22 -16 44 -5 q26 13 52 -3 V100 H2 Z" fill="#8fcf74" opacity=".9"/>' +
        '<rect x="2" y="2" width="96" height="98" rx="6" fill="none" stroke="#efe8d8" stroke-width="7"/>' +
        '<rect x="46" y="2" width="8" height="98" fill="#efe8d8"/>' +
        '<rect x="2" y="47" width="96" height="8" fill="#efe8d8"/>' +
        '<rect x="0" y="99" width="100" height="10" rx="3" fill="#ded5c0"/></svg>';
    },
    shelf: function () {
      return '<svg viewBox="0 0 100 24" aria-hidden="true">' +
        '<g fill="#8a6239">' +
        '<path d="M13 11 h7 v12 l-7 -4 Z"/><path d="M80 11 h7 v12 l-7 -4 Z"/></g>' +
        '<rect x="0" y="2" width="100" height="9" rx="3.5" fill="#b07f4e"/>' +
        '<rect x="0" y="2" width="100" height="3.4" rx="1.7" fill="#cf9a5f"/>' +
        '<g stroke="#9a6c42" stroke-width=".7" opacity=".55">' +
        '<path d="M14 6.5 h22"/><path d="M48 7.4 h30"/></g>' +
        '<rect x="0" y="10" width="100" height="1.6" fill="#7d5730" opacity=".5"/></svg>';
    },
    shelffront: function () {
      return '<svg viewBox="0 0 100 24" aria-hidden="true">' +
        '<rect x="0" y="5.4" width="100" height="5.6" rx="2.4" fill="#a8763f"/>' +
        '<rect x="0" y="9.4" width="100" height="1.8" fill="#7d5730" opacity=".55"/></svg>';
    },
    rug: function () {
      return '<svg viewBox="0 0 100 44" aria-hidden="true">' +
        '<ellipse cx="50" cy="22" rx="49" ry="21" fill="#a8566a"/>' +
        '<ellipse cx="50" cy="22" rx="39" ry="15" fill="none" stroke="#edd6c4" stroke-width="3"/>' +
        '<ellipse cx="50" cy="22" rx="27" ry="10" fill="#c27084"/></svg>';
    },
    counter: function () {
      return '<svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">' +
        '<rect x="0" y="0" width="100" height="5" rx="1.6" fill="#f4f0e6"/>' +
        '<rect x="0" y="4.4" width="100" height="1.8" fill="#d6cfc0"/>' +
        '<rect x="0" y="6" width="100" height="28" fill="#b9825a"/>' +
        '<g stroke="#9c6a47" stroke-width="1" fill="none">' +
        '<path d="M25 6 V34"/><path d="M50 6 V34"/><path d="M75 6 V34"/></g>' +
        '<g fill="#efe8d8"><rect x="33" y="13" width="13" height="2.2" rx="1.1"/>' +
        '<rect x="58" y="13" width="13" height="2.2" rx="1.1"/></g></svg>';
    },
    cupboard: function () {
      return '<svg viewBox="0 0 100 70" aria-hidden="true">' +
        '<rect x="2" y="2" width="96" height="66" rx="5" fill="#b07f4e"/>' +
        '<rect x="7" y="7" width="40" height="56" rx="3" fill="#d9a773"/>' +
        '<rect x="53" y="7" width="40" height="56" rx="3" fill="#d9a773"/>' +
        '<circle cx="42" cy="35" r="3" fill="#7d5730"/>' +
        '<circle cx="58" cy="35" r="3" fill="#7d5730"/></svg>';
    },
    tiles: function () {
      var g = "", r, c;
      for (r = 0; r < 4; r++)
        for (c = 0; c < 10; c++)
          g += '<rect x="' + (c * 10 + 0.7) + '" y="' + (r * 10 + 0.7) +
               '" width="8.6" height="8.6" rx="1.4" fill="#ffffff" opacity=".5"/>';
      return '<svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">' +
        g + '</svg>';
    },
    tub: function () {
      /* A roll-top tub on feet. The old one was a rounded rectangle with a
         flat blue band in it, which is what read as cheap. */
      return '<svg viewBox="0 0 100 56" aria-hidden="true">' +
        '<defs>' +
          '<linearGradient id="tubG" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f1f6f9"/>' +
            '<stop offset="1" stop-color="#dae6ec"/></linearGradient>' +
          '<linearGradient id="waterG" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#a9e0f3"/><stop offset="1" stop-color="#6ab8dc"/></linearGradient>' +
        '</defs>' +
        /* tap */
        '<path d="M92 2 q7 0 7 8 v5" stroke="#c7b27a" stroke-width="3.6" fill="none" stroke-linecap="round"/>' +
        '<circle cx="92" cy="2.5" r="2.6" fill="#d8c48d"/>' +
        /* feet */
        '<g fill="#cfd9e0"><path d="M14 44 q-5 1 -5 6 h12 q0 -5 -5 -6 Z"/>' +
        '<path d="M82 44 q5 1 5 6 H75 q0 -5 5 -6 Z"/></g>' +
        /* body */
        '<path d="M6 14 q0 -3 4 -3 h80 q4 0 4 3 v16 q0 16 -17 16 H23 Q6 46 6 30 Z" fill="url(#tubG)"/>' +
        /* water with a wavy top */
        '<path d="M11 21 q10 3 19 0 t19 0 t19 0 t17 0 v8 q0 12 -13 12 H24 Q11 41 11 29 Z" fill="url(#waterG)"/>' +
        /* foam */
        '<g fill="#ffffff" opacity=".85">' +
        '<circle cx="24" cy="21" r="4.2"/><circle cx="33" cy="19" r="3.2"/>' +
        '<circle cx="63" cy="20" r="3.6"/><circle cx="71" cy="21.5" r="2.6"/></g>' +
        /* rolled rim, drawn last so it sits over the water */
        '<path d="M4 11 h92 q4 0 4 4 t-4 4 H4 q-4 0 -4 -4 t4 -4 Z" fill="#ffffff"/>' +
        '<path d="M4 11 h92 q4 0 4 4 t-4 4 H4 q-4 0 -4 -4 t4 -4 Z" fill="none" stroke="#c6d4dc" stroke-width="1.4"/>' +
        '<path d="M10 30 q0 10 11 10" stroke="#ffffff" stroke-width="2.6" fill="none" opacity=".75" stroke-linecap="round"/>' +
        '</svg>';
    },
    mat: function () {
      return '<svg viewBox="0 0 100 34" aria-hidden="true">' +
        '<rect x="2" y="2" width="96" height="30" rx="8" fill="#6fb6d0"/>' +
        '<rect x="8" y="8" width="84" height="18" rx="5" fill="none" stroke="#a8dcee" stroke-width="2.6"/></svg>';
    },
    flowers: function () {
      var g = "", xs = [10, 31, 52, 73, 92],
          cs = ["#f2778f", "#ffd84a", "#c3aef5", "#ff9a5c", "#fbf4e6"], i, k, a;
      for (i = 0; i < xs.length; i++) {
        g += '<path d="M' + xs[i] + ' 42 V23" stroke="#3d8a3a" stroke-width="2.4" stroke-linecap="round" fill="none"/>';
        g += '<g fill="' + cs[i] + '">';
        for (k = 0; k < 5; k++) {
          a = k * 72 * Math.PI / 180;
          g += '<circle cx="' + (xs[i] + Math.cos(a) * 4.6).toFixed(1) +
               '" cy="' + (20 + Math.sin(a) * 4.6).toFixed(1) + '" r="3.1"/>';
        }
        g += '</g><circle cx="' + xs[i] + '" cy="20" r="2.1" fill="#ffe066"/>';
      }
      return '<svg viewBox="0 0 100 44" aria-hidden="true">' + g + '</svg>';
    },
    grass: function () {
      return '<svg viewBox="0 0 100 26" aria-hidden="true">' +
        '<g fill="none" stroke="#3d8a3a" stroke-width="3" stroke-linecap="round">' +
        '<path d="M10 26 q-2 -12 2 -18"/><path d="M21 26 q3 -11 -1 -17"/>' +
        '<path d="M34 26 q-3 -13 1 -19"/><path d="M46 26 q4 -10 0 -16"/>' +
        '<path d="M60 26 q-3 -12 2 -18"/><path d="M74 26 q3 -11 -1 -17"/>' +
        '<path d="M88 26 q-2 -13 2 -18"/></g></svg>';
    },
    /* ---- added 3.50.0 --------------------------------------------------
       A vanity for the bathroom so the soap and the toothbrush have somewhere
       to live, a crib and a nightstand for the bedroom. */
    vanity: function () {
      return '<svg viewBox="0 0 100 150" aria-hidden="true">' +
        /* mirror */
        '<rect x="18" y="1" width="64" height="58" rx="28" fill="#cfe0e9"/>' +
        '<rect x="21" y="4" width="58" height="52" rx="25" fill="#eaf3f7"/>' +
        '<path d="M30 46 q2 -26 26 -34 q-14 14 -16 34 Z" fill="#ffffff" opacity=".9"/>' +
        '<path d="M58 50 q3 -16 16 -22 q-8 10 -9 22 Z" fill="#ffffff" opacity=".55"/>' +
        '<rect x="18" y="1" width="64" height="58" rx="28" fill="none" stroke="#b7c7d2" stroke-width="3.4"/>' +
        /* splashback and counter */
        '<rect x="6" y="60" width="88" height="7" rx="2.5" fill="#eef3f6"/>' +
        '<rect x="2" y="66" width="96" height="10" rx="4" fill="#f6f9fb"/>' +
        '<rect x="2" y="66" width="96" height="3.4" rx="1.7" fill="#ffffff"/>' +
        /* basin */
        '<path d="M28 68 h44 q4 0 3 5 l-3 11 q-1 4 -5 4 H33 q-4 0 -5 -4 l-3 -11 q-1 -5 3 -5 Z" fill="#e3edf3"/>' +
        '<ellipse cx="50" cy="71" rx="21" ry="4.4" fill="#cfdde6"/>' +
        /* tap */
        '<path d="M48 67 V57 q0 -3 3 -3 h7 q3 0 3 3 v4" stroke="#c9b47c" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<rect x="43" y="64" width="11" height="4" rx="2" fill="#d8c48d"/>' +
        /* cabinet */
        '<rect x="10" y="76" width="80" height="64" rx="4" fill="#b9825a"/>' +
        '<rect x="15" y="81" width="33" height="54" rx="3" fill="#d2a075"/>' +
        '<rect x="52" y="81" width="33" height="54" rx="3" fill="#d2a075"/>' +
        '<circle cx="44" cy="108" r="2.6" fill="#7d5730"/>' +
        '<circle cx="56" cy="108" r="2.6" fill="#7d5730"/>' +
        '<rect x="10" y="140" width="80" height="6" rx="2" fill="#9c6a47"/></svg>';
    },
    crib: function () {
      return '<svg viewBox="0 0 100 92" aria-hidden="true">' +
        '<rect x="8" y="26" width="84" height="40" fill="#f0e2d2" opacity=".55"/>' +
        '<rect x="10" y="52" width="80" height="16" rx="4" fill="#fdf7ee"/>' +
        '<path d="M10 58 h80 v6 q0 4 -4 4 H14 q-4 0 -4 -4 Z" fill="#a8c6d8"/>' +
        '<path d="M14 58 q10 4 20 0 t20 0 t20 0" stroke="#ffffff" stroke-width="1.6" fill="none" opacity=".7"/>' +
        '</svg>';
    },
    cribfront: function () {
      var bars = "", i;
      for (i = 0; i < 11; i++)
        bars += '<rect x="' + (10 + i * 7.6) + '" y="26" width="3.4" height="40" rx="1.7" fill="#d9bfa4"/>';
      return '<svg viewBox="0 0 100 92" aria-hidden="true">' + bars +
        '<rect x="6" y="22" width="88" height="6" rx="3" fill="#c49b74"/>' +
        '<rect x="6" y="22" width="88" height="2.4" rx="1.2" fill="#dcb790"/>' +
        '<rect x="6" y="64" width="88" height="6" rx="3" fill="#c49b74"/>' +
        '<rect x="4" y="16" width="8" height="64" rx="4" fill="#b98a63"/>' +
        '<rect x="88" y="16" width="8" height="64" rx="4" fill="#b98a63"/>' +
        '<circle cx="8" cy="16" r="4.6" fill="#c49b74"/>' +
        '<circle cx="92" cy="16" r="4.6" fill="#c49b74"/>' +
        '<rect x="9" y="80" width="7" height="10" rx="2.5" fill="#a87c57"/>' +
        '<rect x="84" y="80" width="7" height="10" rx="2.5" fill="#a87c57"/></svg>';
    },
    nightstand: function () {
      return '<svg viewBox="0 0 100 86" aria-hidden="true">' +
        '<rect x="4" y="2" width="92" height="9" rx="3.5" fill="#c49b74"/>' +
        '<rect x="4" y="2" width="92" height="3.2" rx="1.6" fill="#dcb790"/>' +
        '<rect x="9" y="11" width="82" height="62" rx="4" fill="#b9825a"/>' +
        '<rect x="15" y="17" width="70" height="22" rx="3" fill="#d2a075"/>' +
        '<rect x="15" y="44" width="70" height="22" rx="3" fill="#d2a075"/>' +
        '<rect x="40" y="26" width="20" height="3.4" rx="1.7" fill="#7d5730"/>' +
        '<rect x="40" y="53" width="20" height="3.4" rx="1.7" fill="#7d5730"/>' +
        '<rect x="12" y="73" width="8" height="12" rx="2.5" fill="#a87c57"/>' +
        '<rect x="80" y="73" width="8" height="12" rx="2.5" fill="#a87c57"/></svg>';
    },
    sun: function () {
      return '<svg viewBox="0 0 100 100" aria-hidden="true">' +
        '<circle cx="50" cy="50" r="34" fill="#ffe066"/>' +
        '<circle cx="50" cy="50" r="46" fill="#ffe066" opacity=".22"/></svg>';
    }
  };

  function addDecor() {
    (scene.decor || []).forEach(function (d) {
      var el = document.createElement("div");
      el.className = "scene-decor";
      el.setAttribute("aria-hidden", "true");
      el.style.left = d.x + "%";
      el.style.top = d.y + "%";
      el.style.width = d.s + "%";
      if (d.flip) el.style.setProperty("--flip", "-1");
      if (d.o != null) el.style.opacity = String(d.o);
      el.style.zIndex = String(d.z == null ? 2 : d.z);
      el.innerHTML = (DECOR[d.k] || DECOR.bush)();
      wrap.appendChild(el);
    });
  }

  function start(host, sceneId) {
    CFG = window.CONFIG;
    stage = host.stage;
    scene = CFG.scenes.filter(function (s) { return s.id === sceneId; })[0];
    if (!scene) return;

    wrap = document.createElement("div");
    wrap.className = "scene-wrap";
    wrap.style.setProperty("--sky-1", scene.sky[0]);
    wrap.style.setProperty("--sky-2", scene.sky[1]);
    wrap.style.setProperty("--ground", scene.ground);
    wrap.style.setProperty("--ground-top", scene.groundTop + "%");
    if (scene.ground2) wrap.style.setProperty("--ground-2", scene.ground2);
    /* Underwater has no sky, so it gets no sun and no horizon rise. */
    if (scene.sun === false) wrap.classList.add("no-sun");

    /* The word appears BESIDE the thing she touched, not in a bar at the
       bottom where it kept landing behind another animal. It also sits above
       everything, so it is never covered. */
    labelEl = document.createElement("div");
    labelEl.className = "spot-label";
    labelEl.setAttribute("aria-live", "polite");

    addDecor();

    items = [];
    /* Back to front: something lower on the screen is nearer, so it is drawn
       later and wins a tap where two overlap. */
    scene.items.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (it) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "scene-item";
      b.setAttribute("aria-label", it.n);
      b.style.left = it.x + "%";
      b.style.top = it.y + "%";
      b.style.width = it.s + "%";
      b.style.zIndex = String(10 + Math.round(it.y));
      b.innerHTML = '<img src="' + CFG.sceneDir + scene.id + "/" + it.f + ".webp" +
                    (CFG.assetVersion || "") + '" alt="" draggable="false">';
      b.addEventListener("pointerdown", function (e) { e.stopPropagation(); tap(it, b); });
      b.addEventListener("click", function (e) {
        e.preventDefault(); e.stopPropagation();
        if (!window.Sound.spokeSince(it._at || 0)) window.Sound.say(it.n);
      });
      wrap.appendChild(b);
      items.push(b);
    });

    stage.appendChild(wrap);
    stage.appendChild(labelEl);
  }

  function tap(it, el) {
    it._at = Date.now();
    /* Name first, then the thing's own noise once the name has finished. */
    window.Sound.sayThen(it.n, it.sound, it.call, it.sfx);
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }

    items.forEach(function (x) { x.classList.remove("hit"); });
    void el.offsetWidth;
    el.classList.add("hit");

    placeLabel(el, it.n);
  }

  /* Above the thing when there is room, below it when there is not. */
  function placeLabel(el, text) {
    if (!labelEl || !wrap) return;
    var r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    labelEl.textContent = text;
    labelEl.classList.remove("show", "below");
    void labelEl.offsetWidth;
    var above = r.top - w.top - 10;
    if (r.top - 70 < 0) {
      labelEl.classList.add("below");
      labelEl.style.top = (r.bottom - w.top + 10) + "px";
    } else {
      labelEl.style.top = above + "px";
    }
    labelEl.style.left = (r.left - w.left + r.width / 2) + "px";
    labelEl.classList.add("show");
  }

  function stop() {
    if (stage) stage.innerHTML = "";
    wrap = null; labelEl = null; items = [];
  }

  return { make: make };
})();
