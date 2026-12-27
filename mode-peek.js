/* ===========================================================================
   mode-peek.js — "Peekaboo!": six little doors with someone behind each one.

   Why this game exists: object permanence — knowing a thing still exists when
   you cannot see it — is the thing a 12-18 month old is actually working on.
   A door that hides an animal and gives it back is that lesson, and the whole
   interaction is one tap, which is the only gesture she reliably has.

   - Six doors, 3 x 2. Tap one: it swings open, the animal behind it pops in,
     the app says "Peekaboo", then the animal's name, then its noise.
   - The door closes itself after a few seconds and quietly swaps in a
     different animal, so the same door is a surprise again.
   - Nothing is placed in the top corners: the exit guard lives there.

   This file injects its own CSS instead of adding to style.css. style.css is
   edited by both sessions working on this repo and a whole-file upload there
   has already destroyed work twice; a self-contained module cannot do that.
   =========================================================================== */
window.ModePeek = (function () {
  "use strict";

  var CELLS = 6;
  var OPEN_MS = 3200;        /* how long the door stays open               */
  var SWAP_MS = 520;         /* after it shuts, before the animal is swapped */

  var stage, wrap, styleEl, cells = [], pool = [], timers = [];

  /* ---- CSS -------------------------------------------------------------- */
  var CSS = [
    '.pk-wrap{position:absolute;inset:0;display:flex;align-items:center;',
      'justify-content:center;padding:128px 4vw 5vh;box-sizing:border-box;}',
    '.pk-grid{display:grid;grid-template-columns:repeat(3,1fr);',
      'grid-template-rows:repeat(2,1fr);gap:clamp(12px,2.6vw,30px);',
      'width:100%;height:100%;max-width:1180px;}',
    '.pk-cell{position:relative;perspective:900px;border:0;padding:0;margin:0;',
      'background:none;-webkit-tap-highlight-color:transparent;cursor:pointer;',
      'touch-action:manipulation;}',
    '.pk-back{position:absolute;inset:0;border-radius:clamp(14px,2.4vw,26px);',
      'background:radial-gradient(circle at 50% 38%,#ffffff 0%,#e9eef5 72%);',
      'display:flex;align-items:center;justify-content:center;overflow:hidden;',
      'box-shadow:inset 0 6px 22px rgba(23,34,54,.22);}',
    '.pk-back img{width:72%;height:72%;object-fit:contain;',
      'transform:scale(.4);opacity:0;transition:none;pointer-events:none;',
      '-webkit-user-drag:none;user-select:none;}',
    '.pk-cell.open .pk-back img{animation:pk-pop .5s cubic-bezier(.2,1.5,.5,1) forwards;}',
    '@keyframes pk-pop{0%{transform:scale(.35) translateY(14%);opacity:0}',
      '60%{transform:scale(1.08) translateY(0);opacity:1}',
      '100%{transform:scale(1) translateY(0);opacity:1}}',
    '.pk-door{position:absolute;inset:0;border-radius:clamp(14px,2.4vw,26px);',
      'transform-origin:left center;transform:rotateY(0deg);',
      'transition:transform .52s cubic-bezier(.4,.05,.2,1);',
      'background:linear-gradient(150deg,var(--d1) 0%,var(--d2) 100%);',
      'box-shadow:0 8px 20px rgba(14,22,38,.34),inset 0 2px 0 rgba(255,255,255,.34);',
      'display:flex;align-items:center;justify-content:center;',
      'backface-visibility:hidden;}',
    '.pk-cell.open .pk-door{transform:rotateY(-108deg);}',
    '.pk-knob{width:clamp(13px,2vw,21px);height:clamp(13px,2vw,21px);',
      'border-radius:50%;background:rgba(255,255,255,.9);',
      'box-shadow:0 2px 5px rgba(0,0,0,.3);position:absolute;right:9%;}',
    '.pk-panel{position:absolute;inset:11% 9%;border-radius:clamp(8px,1.4vw,14px);',
      'border:3px solid rgba(255,255,255,.26);}',
    '.pk-label{position:absolute;left:50%;bottom:4%;transform:translateX(-50%);',
      'font:700 clamp(15px,2.3vw,27px)/1 system-ui,-apple-system,sans-serif;',
      'color:#15213a;background:rgba(255,255,255,.93);border-radius:999px;',
      'padding:.38em .85em;opacity:0;transition:opacity .22s;pointer-events:none;',
      'white-space:nowrap;box-shadow:0 3px 10px rgba(14,22,38,.2);}',
    '.pk-cell.open .pk-label{opacity:1;}',
    '@media (prefers-reduced-motion:reduce){',
      '.pk-door{transition-duration:.01ms}',
      '.pk-cell.open .pk-back img{animation-duration:.01ms}}'
  ].join("");

  /* ---- the cast --------------------------------------------------------- */
  /* Reuses the Animals theme, so every sticker and every baked word this game
     needs is already shipped and already proven on another screen. */
  function buildPool() {
    var CFG = window.CONFIG;
    var th = CFG.themes && CFG.themes.animals;
    if (!th || !th.objects) return [];
    var dir = (th.objectDir || "objects/animals/").replace(/\/$/, "") + "/";
    return th.objects.map(function (o) {
      return {
        name: o.say || o.name,
        src: dir + o.f + ".webp" + (CFG.assetVersion || ""),
        sound: o.sound, call: o.call, sfx: o.sfx
      };
    });
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* A fresh animal for this cell that is not already showing in another one. */
  function pick(exclude) {
    var free = pool.filter(function (p) { return exclude.indexOf(p.name) < 0; });
    if (!free.length) free = pool;
    return free[Math.floor(Math.random() * free.length)];
  }

  function onScreen(skipCell) {
    return cells.filter(function (c) { return c !== skipCell && c.animal; })
                .map(function (c) { return c.animal.name; });
  }

  function dress(cell) {
    var a = pick(onScreen(cell));
    cell.animal = a;
    cell.img.src = a.src;
    cell.label.textContent = a.name;
    cell.el.setAttribute("aria-label", "A door. Tap to see who is hiding.");
  }

  function clearTimer(cell) {
    if (cell.t) { clearTimeout(cell.t); cell.t = null; }
    if (cell.t2) { clearTimeout(cell.t2); cell.t2 = null; }
  }

  function open(cell) {
    if (cell.isOpen) return;
    cell.isOpen = true;
    cell.el.classList.add("open");
    clearTimer(cell);

    var a = cell.animal;
    /* "Peekaboo" first, then the name, then the noise. sayThen only chains one
       step, so the name-and-noise pair is started once Peekaboo has landed —
       through Sound, never speechSynthesis, so the tap policy still holds. */
    if (window.Sound) {
      var said = window.Sound.sayThen("Peekaboo", null, null, null, 120);
      var lead = said ? 760 : 0;
      cell.t2 = setTimeout(function () {
        cell.t2 = null;
        window.Sound.sayThen(a.name, a.sound, a.call, a.sfx);
      }, lead);
    }
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }

    cell.t = setTimeout(function () { shut(cell); }, OPEN_MS);
    timers.push(cell.t);
  }

  function shut(cell) {
    clearTimer(cell);
    cell.isOpen = false;
    cell.el.classList.remove("open");
    cell.t = setTimeout(function () { cell.t = null; dress(cell); }, SWAP_MS);
    timers.push(cell.t);
  }

  /* ---- lifecycle -------------------------------------------------------- */
  function start(host) {
    var CFG = window.CONFIG;
    stage = host.stage;
    pool = buildPool();
    if (!pool.length) return;

    styleEl = document.createElement("style");
    styleEl.id = "pk-style";
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);

    wrap = document.createElement("div");
    wrap.className = "pk-wrap";
    var grid = document.createElement("div");
    grid.className = "pk-grid";

    var colours = shuffle((CFG.bubbleColors || []).slice());
    cells = [];

    for (var i = 0; i < CELLS; i++) {
      var c = colours[i % (colours.length || 1)] || { c1: "#7fd4f0", c2: "#3577c9" };

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pk-cell";

      var back = document.createElement("div");
      back.className = "pk-back";
      var img = document.createElement("img");
      img.alt = ""; img.draggable = false;
      back.appendChild(img);

      var label = document.createElement("span");
      label.className = "pk-label";
      back.appendChild(label);

      var door = document.createElement("div");
      door.className = "pk-door";
      door.style.setProperty("--d1", c.c1);
      door.style.setProperty("--d2", c.c2);
      door.innerHTML = '<span class="pk-panel"></span><span class="pk-knob"></span>';

      btn.appendChild(back);
      btn.appendChild(door);
      grid.appendChild(btn);

      var cell = { el: btn, img: img, label: label, animal: null,
                   isOpen: false, t: null, t2: null };
      cells.push(cell);
      dress(cell);

      /* pointerdown, not click: the utterance has to be requested inside the
         gesture or iOS drops it. Same rule the body screen taught us. */
      (function (cl) {
        btn.addEventListener("pointerdown", function (e) {
          e.stopPropagation();
          if (cl.isOpen) return;
          open(cl);
        });
        btn.addEventListener("click", function (e) { e.preventDefault(); });
      })(cell);
    }

    wrap.appendChild(grid);
    stage.appendChild(wrap);
  }

  function stop() {
    cells.forEach(clearTimer);
    timers.forEach(function (t) { clearTimeout(t); });
    timers = []; cells = [];
    if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    styleEl = null;
    if (stage) stage.innerHTML = "";
    wrap = null;
  }

  return { id: "peek", start: start, stop: stop, resize: function () {} };
})();
