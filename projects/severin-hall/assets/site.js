/* ============================================================
   SEVERIN & HALL — motion layer
   Additive by design: every effect below is an enhancement on
   top of a page that already reads correctly without it.
   One deliberate pin (the cloth sequencer, step 1b) — a real
   step-through configurator, which is the explicit carve-out
   in scroll-motion-craft rule #1. Nothing else pins.
   ============================================================ */
(function () {
  'use strict';

  var hasGSAP = typeof window.gsap !== 'undefined';
  var reduced = !window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  var navCheck = null;   /* set by initNavState, also driven off Lenis */
  var pendingEnters = [];   /* [data-r] triggers awaiting an "already in view" check, see flushPendingEnters */

  /* --------------------------------------------------------
     ALWAYS-ON behaviour (works with reduced motion / no GSAP)
     -------------------------------------------------------- */

  var clothAPI = initClothGallery();
  initForm();
  initNavState();

  if (!hasGSAP) { console.warn('[S&H] GSAP unavailable — static page served.'); return; }

  gsap.registerPlugin(ScrollTrigger);
  var hasSplit = typeof window.SplitText !== 'undefined';
  var hasDraw = typeof window.DrawSVGPlugin !== 'undefined';
  if (hasSplit) gsap.registerPlugin(SplitText);
  if (hasDraw) gsap.registerPlugin(DrawSVGPlugin);

  /* --------------------------------------------------------
     Lenis smooth scroll — motion, so reduced-motion opts out
     -------------------------------------------------------- */
  var lenis = null;
  if (!reduced && typeof window.Lenis !== 'undefined') {
    lenis = new Lenis({
      duration: 1.1,
      easing: function (t) { return 1 - Math.pow(1 - t, 3); },
      smoothWheel: true,
      touchMultiplier: 1.4
    });
    lenis.on('scroll', ScrollTrigger.update);
    /* Lenis's own scrollTo doesn't always emit a native scroll event,
       so the nav state is driven from Lenis directly too. */
    lenis.on('scroll', function () { if (navCheck) navCheck(); });
    gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
    gsap.ticker.lagSmoothing(0);
    /* Lenis owns the scroll position: anything programmatic must go
       through it (window.scrollTo desyncs it), so expose the instance. */
    window.lenis = lenis;

    /* Lenis measures its own scroll limit once at construction. The
       cloth sequencer's pin (step 1b) inserts a pin-spacer that adds
       real height to the document AFTER that measurement, so without
       this, Lenis silently clamps to the pre-pin document height and
       the entire back half of the page becomes unreachable by wheel/
       touch scroll (confirmed: it clamped at 9532px on a 13722px
       document). ScrollTrigger's own 'refresh' event is the correct
       hook — it fires exactly when GSAP has finished resizing things
       that change document height (pins included). */
    ScrollTrigger.addEventListener('refresh', function () { lenis.resize(); });
  }

  /* in-page anchors routed through Lenis when it owns the scroll */
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var id = a.getAttribute('href');
      if (!id || id === '#') return;
      var target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      if (lenis) lenis.scrollTo(target, { offset: -20, duration: 1.35 });
      else target.scrollIntoView();
    });
  });

  /* --------------------------------------------------------
     Everything below is gated on prefers-reduced-motion
     -------------------------------------------------------- */
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', function () {

    /* ---- 1. line-mask headline reveals ------------------
       Line breaks are authored as .ln spans, so we wrap them
       ourselves rather than measuring layout. Deterministic,
       and nothing to re-split on resize.

       Reference-site check: obsidianassembly.com splits its
       headlines to `char[random(0,10)]` — per-character reveal
       with a randomized delay, not a uniform per-line stagger.
       With SplitText available we split each line's characters
       and stagger them with from:'random', so the cascade reads
       organic rather than metronomic; without it, the whole
       line still translates up as a safe fallback.            */
    document.querySelectorAll('[data-split="lines"]').forEach(function (block) {
      var lines = block.querySelectorAll('.ln');
      if (!lines.length) return;

      var allChars = [];
      lines.forEach(function (ln) {
        if (ln.dataset.masked) return;
        var inner = document.createElement('span');
        inner.className = 'ln-i';
        while (ln.firstChild) inner.appendChild(ln.firstChild);
        ln.appendChild(inner);
        ln.classList.add('mask-line');
        ln.dataset.masked = '1';

        if (hasSplit) {
          var split = SplitText.create(inner, { type: 'chars', charsClass: 'ch' });
          /* SplitText's char wrapper is a <div>; without an explicit
             display it falls back to block-level (one character per
             row) rather than sitting inline. Force it so the split
             degrades safely regardless of SplitText's own defaults. */
          gsap.set(split.chars, { display: 'inline-block' });
          allChars = allChars.concat(split.chars);
        }
      });

      if (hasSplit && allChars.length) {
        gsap.fromTo(allChars,
          { yPercent: 130, autoAlpha: 0 },
          {
            yPercent: 0, autoAlpha: 1, duration: 0.6, ease: 'power2.out',
            stagger: { each: 0.016, from: 'random' },
            scrollTrigger: { trigger: block, start: 'top 88%', once: true }
          });
      } else {
        gsap.fromTo(block.querySelectorAll('.ln-i'),
          { yPercent: 112 },
          {
            yPercent: 0,
            duration: 1.05,
            ease: 'power3.out',
            stagger: 0.085,
            scrollTrigger: { trigger: block, start: 'top 88%', once: true }
          });
      }
    });

    /* ---- 1b. scroll-driven cloth sequencer --------------
       The reference's signature move: a sticky image stack
       whose active frame is driven by scroll progress, not
       by a click alone (`sticky-container` + `sequence-trigger`
       in its markup). The cloth gallery already had a working
       click/keyboard gallery — this pins it for one deliberate,
       intentional reason (a step-through configurator), which
       is exactly the carve-out the zero-pin rule allows. The
       buttons/dots now jump the scroll position instead of
       setting state directly, so scroll stays the single
       source of truth for which swatch is active.            */
    if (clothAPI) {
      var galleryEl = document.getElementById('cloth-gallery');
      var clothCount = clothAPI.count;
      var clothST = ScrollTrigger.create({
        trigger: galleryEl,
        start: 'top top+=90',
        end: function () { return '+=' + (clothCount * Math.max(460, window.innerHeight * 0.68)); },
        pin: true,
        anticipatePin: 1,
        scrub: 0.35,
        onUpdate: function (self) {
          var idx = Math.min(clothCount - 1, Math.floor(self.progress * clothCount));
          if (idx !== clothAPI.current()) clothAPI.go(idx);
        }
      });

      clothAPI.setNavigate(function (n) {
        var target = Math.max(0, Math.min(clothCount - 1, n));
        var p = (target + 0.5) / clothCount;
        var y = clothST.start + p * (clothST.end - clothST.start);
        if (lenis) lenis.scrollTo(y, { duration: 1.0 });
        else window.scrollTo({ top: y, behavior: 'smooth' });
      });
    }

    /* ---- 2. calm baseline: fade-up on enter AND exit ----
       Reference-site check: obsidianassembly.com animates
       elements out as they leave (`string-exit-el`,
       `string-exit-vp`) with a duration asymmetry — a quick
       entrance, a slower settle-out (its own markup carries
       `entering-duration`/`leaving-duration` as separate
       values). Previously every [data-r] element played once
       and stayed; now it round-trips, and different sections
       get a distinct enter/leave feel instead of one ease
       reused everywhere.                                     */
    var EASE_BANDS = [
      { sel: '.hero', enter: 'power3.out', leave: 'power1.out', dIn: 0.5, dOut: 1.0 },
      { sel: '.manifesto', enter: 'power4.out', leave: 'power1.inOut', dIn: 0.6, dOut: 1.2 },
      { sel: '#cloth', enter: 'back.out(1.5)', leave: 'power2.in', dIn: 0.55, dOut: 0.9 },
      { sel: '.commission', enter: 'expo.out', leave: 'power1.out', dIn: 0.5, dOut: 1.3 },
      { sel: '.room', enter: 'power3.out', leave: 'power1.out', dIn: 0.6, dOut: 1.1 },
      { sel: '.terms-panel', enter: 'circ.out', leave: 'power2.inOut', dIn: 0.5, dOut: 1.0 }
    ];
    function bandFor(el) {
      for (var b = 0; b < EASE_BANDS.length; b++) {
        if (el.closest(EASE_BANDS[b].sel)) return EASE_BANDS[b];
      }
      return { enter: 'power2.out', leave: 'power1.out', dIn: 0.55, dOut: 1.0 };
    }

    gsap.utils.toArray('[data-r]').forEach(function (el) {
      var band = bandFor(el);
      gsap.set(el, { y: 26, autoAlpha: 0 });
      var enter = function () { gsap.to(el, { y: 0, autoAlpha: 1, duration: band.dIn, ease: band.enter, overwrite: 'auto' }); };
      var leave = function () { gsap.to(el, { y: -16, autoAlpha: 0, duration: band.dOut, ease: band.leave, overwrite: 'auto' }); };
      var leaveBack = function () { gsap.to(el, { y: 26, autoAlpha: 0, duration: band.dOut, ease: band.leave, overwrite: 'auto' }); };

      var st = ScrollTrigger.create({
        trigger: el,
        start: 'top 90%',
        end: 'bottom 8%',
        onEnter: enter,
        onEnterBack: enter,
        onLeave: leave,
        onLeaveBack: leaveBack
      });

      /* A bare ScrollTrigger.create() only fires its callbacks on a
         boundary CROSSING — an element already inside the active
         range at creation (everything visible above the fold at
         load) is marked active silently, with onEnter never called.
         Checking st.isActive right here isn't enough either: this
         early in page load, before fonts/layout settle, ScrollTrigger's
         own measurement of the trigger can still be wrong, so it's
         re-checked once positions are trustworthy — see
         flushPendingEnters, run after each ScrollTrigger.refresh(). */
      pendingEnters.push({ st: st, el: el, enter: enter });
    });

    /* ---- 3. scrubbed word-by-word colour resolve -------- */
    var manifesto = document.querySelector('[data-scrub-words]');
    if (manifesto && hasSplit) {
      var split = SplitText.create(manifesto, { type: 'words', wordsClass: 'w' });
      gsap.fromTo(split.words,
        { color: '#67655F' },
        {
          color: '#F2F0EA',
          ease: 'none',
          stagger: 0.6,
          scrollTrigger: {
            trigger: manifesto,
            start: 'top 82%',
            end: 'bottom 46%',
            scrub: 0.6
          }
        });
    }

    /* ---- 4. draw-on-scroll thread line ------------------ */
    document.querySelectorAll('.thread').forEach(function (svg) {
      var paths = svg.querySelectorAll('path[data-draw]');
      if (!paths.length) return;
      var host = svg.parentElement;

      paths.forEach(function (p, i) {
        var st = {
          trigger: host,
          start: 'top 92%',
          end: 'bottom 35%',
          scrub: 0.8
        };
        if (hasDraw) {
          gsap.fromTo(p, { drawSVG: '0%' }, { drawSVG: '100%', ease: 'none', delay: i * 0.04, scrollTrigger: st });
        } else {
          /* hand-rolled dasharray fallback */
          var len = p.getTotalLength ? p.getTotalLength() : 1000;
          p.style.strokeDasharray = len;
          gsap.fromTo(p, { strokeDashoffset: len }, { strokeDashoffset: 0, ease: 'none', scrollTrigger: st });
        }
      });
    });

    /* ---- 5. velocity-aware glide parallax ---------------
       One ticker owns both scroll-position parallax and the
       extra velocity offset, so nothing fights over `y`.    */
    var glides = [];
    document.querySelectorAll('[data-glide]').forEach(function (el) {
      glides.push({ el: el, amt: parseFloat(el.dataset.glide) || 0, cur: 0, tgt: 0 });
    });
    var roomImg = document.getElementById('room-img');
    if (roomImg) glides.push({ el: roomImg, amt: -6, cur: 0, tgt: 0 });

    var vel = 0;
    if (lenis) lenis.on('scroll', function (e) { vel = e.velocity || 0; });

    if (glides.length) {
      var clampV = gsap.utils.clamp(-26, 26);   /* velocity share, px */
      var clampT = gsap.utils.clamp(-42, 42);   /* total offset, px  */

      gsap.ticker.add(function () {
        var vh = window.innerHeight;
        /* read phase — all measurements first, no interleaved writes */
        for (var i = 0; i < glides.length; i++) {
          var g = glides[i];
          var r = g.el.getBoundingClientRect();
          if (r.bottom < -200 || r.top > vh + 200) { g.tgt = g.cur; continue; }
          var prog = (r.top + r.height / 2 - vh / 2) / vh;     /* ~-1 … 1 */
          g.tgt = clampT(prog * g.amt * 5 + clampV(vel * g.amt * 0.12));
        }
        /* write phase */
        for (var j = 0; j < glides.length; j++) {
          var h = glides[j];
          h.cur += (h.tgt - h.cur) * 0.09;
          h.el.style.transform = 'translate3d(0,' + h.cur.toFixed(2) + 'px,0)';
        }
      });
    }

    /* ---- 6. magnetic cursor + magnetic targets ---------- */
    var fine = window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    var cursor = document.getElementById('cursor');
    if (fine && cursor) {
      var cx = window.innerWidth / 2, cy = window.innerHeight / 2, tx = cx, ty = cy;
      window.addEventListener('mousemove', function (e) {
        tx = e.clientX; ty = e.clientY;
        cursor.classList.add('is-on');
      }, { passive: true });
      document.addEventListener('mouseleave', function () { cursor.classList.remove('is-on'); });

      gsap.ticker.add(function () {
        cx += (tx - cx) * 0.16;
        cy += (ty - cy) * 0.16;
        cursor.style.transform = 'translate3d(' + cx.toFixed(2) + 'px,' + cy.toFixed(2) + 'px,0)';
      });

      document.querySelectorAll('a,button,input,select,textarea,[data-magnetic]').forEach(function (el) {
        el.addEventListener('mouseenter', function () { cursor.classList.add('is-big'); });
        el.addEventListener('mouseleave', function () { cursor.classList.remove('is-big'); });
      });

      /* pull the element itself toward the pointer */
      document.querySelectorAll('[data-magnetic]').forEach(function (el) {
        var qx = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3.out' });
        var qy = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3.out' });
        el.addEventListener('mousemove', function (e) {
          var r = el.getBoundingClientRect();
          qx((e.clientX - (r.left + r.width / 2)) * 0.22);
          qy((e.clientY - (r.top + r.height / 2)) * 0.32);
        });
        el.addEventListener('mouseleave', function () { qx(0); qy(0); });
      });
    }

    /* ---- 7. hero settle on load ------------------------- */
    var heroFig = document.querySelector('.hero-fig .frame');
    if (heroFig) {
      gsap.fromTo(heroFig, { clipPath: 'inset(100% 0% 0% 0%)' },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.5, ease: 'power3.inOut', delay: 0.15 });
    }

    return function () { /* matchMedia cleanup handled by GSAP */ };
  });

  /* --------------------------------------------------------
     GUARDRAILS — the documented #1 failure mode
     Fonts change text height, which moves every trigger.
     Refresh after fonts and after load, then sweep for any
     element left stranded at opacity:0 by a stale trigger.

     This also sweeps on a debounced scroll, not just at load:
     a ScrollTrigger callback firing depends on catching a
     boundary crossing, and a fast enough programmatic jump (or
     any other reason a crossing gets missed) can leave a single
     element stuck invisible arbitrarily far down the page, long
     after the load-time checks have already run. Cheap safety
     net, real cost only when it actually finds something.
     -------------------------------------------------------- */
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { ScrollTrigger.refresh(); flushPendingEnters(); });
  }
  window.addEventListener('load', function () {
    ScrollTrigger.refresh();
    flushPendingEnters();
    setTimeout(sweepStranded, 900);
    setTimeout(sweepStranded, 2500);
  });
  /* also try once right away — the common case (fonts already cached,
     layout already stable) needs no delay at all before the initial
     above-the-fold content appears. */
  flushPendingEnters();

  var sweepScrollTimer = null;
  window.addEventListener('scroll', function () {
    clearTimeout(sweepScrollTimer);
    sweepScrollTimer = setTimeout(sweepStranded, 220);
  }, { passive: true });

  function flushPendingEnters() {
    pendingEnters.forEach(function (p) {
      if (p.st.isActive && parseFloat(getComputedStyle(p.el).opacity) < 0.5) p.enter();
    });
  }

  function sweepStranded() {
    var vh = window.innerHeight;
    document.querySelectorAll('[data-r],.ln-i,.ch').forEach(function (el) {
      var r = el.getBoundingClientRect();
      /* [data-r] elements now legitimately sit hidden above OR below
         the fold (they exit on leave, not just enter-once), so only
         a hidden element actually inside the viewport is stranded. */
      if (r.bottom < 0 || r.top > vh) return;
      var cs = getComputedStyle(el);
      if (parseFloat(cs.opacity) < 0.05 || cs.visibility === 'hidden') {
        gsap.set(el, { clearProps: 'all' });
      }
    });
  }

  /* ========================================================
     COMPONENTS
     ======================================================== */

  function initClothGallery() {
    var frames = document.getElementById('cloth-frames');
    if (!frames) return null;

    var cloths = [
      { name: 'Midnight Charcoal', weight: '11oz', mill: 'Fox Brothers, Somerset', weave: 'Plain worsted', best: 'Everything, forever',
        note: 'The cloth we recommend when a man owns one suit. Dense enough to hold a crease through a long day, dry enough never to shine.' },
      { name: 'Ash Herringbone', weight: '13oz', mill: 'Dugdale Bros, Huddersfield', weave: 'Herringbone', best: 'Winter, daily wear',
        note: 'Reads plain grey across a room and shows its structure only up close. The most forgiving cloth in the book, and the hardest to wear out.' },
      { name: 'Field Grey Flannel', weight: '14oz', mill: 'Holland &amp; Sherry, Peebles', weave: 'Milled flannel', best: 'A second commission',
        note: 'A soft nap that drapes rather than hangs. Heavy, quiet, and unmistakably not a business suit — which is rather the point.' },
      { name: 'Deep Pine Twill', weight: '12oz', mill: 'Drapers, Biella', weave: 'Fine twill', best: 'Evening, odd jackets',
        note: 'Almost black until light hits it. The one cloth here we would call a decision rather than a default.' },
      { name: 'Camel Hopsack', weight: '10oz', mill: 'Standeven, Yorkshire', weave: 'Open hopsack', best: 'Summer, travel',
        note: 'An open weave that moves air. Creases readily and recovers just as readily, which is the trade you make for July.' }
    ];

    var figs = Array.prototype.slice.call(frames.querySelectorAll('figure'));
    var nowEl = document.getElementById('cloth-now');
    var nameEl = document.getElementById('cloth-name');
    var specsEl = document.getElementById('cloth-specs');
    var noteEl = document.getElementById('cloth-note');
    var dotsEl = document.getElementById('cloth-dots');
    var i = 0;
    /* default: buttons set state directly. Once the scroll sequencer
       attaches (see step 1b below), it replaces this with a function
       that scrolls the page instead — scroll position becomes the
       single source of truth and the buttons just jump to it. */
    var navigate = function (n) { go(n); };

    /* numbered dots — the numbering is the design, not a bullet */
    cloths.forEach(function (c, n) {
      var li = document.createElement('li');
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = String(n + 1).padStart(2, '0');
      b.setAttribute('aria-label', 'Show ' + c.name);
      b.addEventListener('click', function () { navigate(n); });
      li.appendChild(b);
      dotsEl.appendChild(li);
    });
    var dotBtns = Array.prototype.slice.call(dotsEl.querySelectorAll('button'));

    function go(n) {
      i = (n + cloths.length) % cloths.length;
      var c = cloths[i];
      figs.forEach(function (f, k) { f.classList.toggle('is-active', k === i); });
      nowEl.textContent = String(i + 1).padStart(2, '0');
      nameEl.textContent = c.name;
      specsEl.innerHTML =
        '<li><span class="k">Weight</span><span class="v">' + c.weight + '</span></li>' +
        '<li><span class="k">Mill</span><span class="v">' + c.mill + '</span></li>' +
        '<li><span class="k">Weave</span><span class="v">' + c.weave + '</span></li>' +
        '<li><span class="k">Best for</span><span class="v">' + c.best + '</span></li>';
      noteEl.textContent = c.note;
      dotBtns.forEach(function (b, k) { b.setAttribute('aria-current', k === i ? 'true' : 'false'); });
    }

    document.getElementById('cloth-prev').addEventListener('click', function () { navigate(i - 1); });
    document.getElementById('cloth-next').addEventListener('click', function () { navigate(i + 1); });

    document.getElementById('cloth-gallery').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { navigate(i - 1); }
      if (e.key === 'ArrowRight') { navigate(i + 1); }
    });

    /* only now hand the stack over to the crossfade */
    frames.classList.add('is-live');
    go(0);

    return {
      go: go,
      current: function () { return i; },
      count: cloths.length,
      setNavigate: function (fn) { navigate = fn; }
    };
  }

  function initForm() {
    var form = document.getElementById('intro-form');
    if (!form) return;
    var status = document.getElementById('form-status');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = form.querySelector('#f-name');
      var email = form.querySelector('#f-email');

      if (!name.value.trim()) { status.textContent = 'A name, please.'; name.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) {
        status.textContent = 'That email does not look right.'; email.focus(); return;
      }

      status.textContent = 'Thank you — the house will reply within three days. (Demonstration build: nothing was sent.)';
      form.querySelector('button[type="submit"] .t').textContent = 'Request Received';
    });
  }

  /* The nav is fixed and bone-coloured, so over the cream sections it
     would be unreadable. It inverts to ink whenever a light band sits
     under it, and takes a scrim once away from the top.
     Driven by geometry rather than one trigger per section: adjacent
     light sections would otherwise race each other's toggles. */
  function initNavState() {
    var nav = document.getElementById('nav');
    if (!nav) return;

    var lightBands = [].slice.call(document.querySelectorAll('.section--light,.divider--dark'));
    var stuck = false, ink = false;
    var PROBE = 30;   /* px down the page — inside the nav bar itself */

    function check() {
      var y = window.scrollY || window.pageYOffset || document.documentElement.scrollTop;

      var wantStuck = y > 80;
      if (wantStuck !== stuck) { stuck = wantStuck; nav.classList.toggle('is-stuck', stuck); }

      var wantInk = false;
      for (var i = 0; i < lightBands.length; i++) {
        var r = lightBands[i].getBoundingClientRect();
        if (r.top <= PROBE && r.bottom >= PROBE) { wantInk = true; break; }
      }
      if (wantInk !== ink) { ink = wantInk; nav.classList.toggle('is-ink', ink); }
    }

    navCheck = check;
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check();
  }
})();
