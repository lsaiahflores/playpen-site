/* Playpen away from home (2026-11-29). The phone's home-screen app for using Playpen from anywhere.
 *
 * Playpen runs on the person's computer. When "Away from home Wi-Fi" is on there, the computer opens a Cloudflare tunnel
 * and leaves its current address in a private mailbox on ntfy.sh, locked (AES-GCM) with a key only this phone has. The
 * code the computer shows opens this page with, after the # (never sent to any server):
 *     <mailbox name>.<key>.<this phone's away key>
 * This page reads the mailbox, unlocks the newest address, checks the computer answers, and opens Playpen there. When
 * the computer is off it says so, plainly, with NEKODE's game, and tries again by itself.
 */
(function () {
  'use strict';
  var SHELL = 'https://playpen.site/phone/';
  var RELAY = 'https://ntfy.sh/';
  var TUNNEL = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/;
  var $ = function (id) { return document.getElementById(id); };

  // ---- this phone's bundle: from the address (the code just scanned, or the home-screen icon), else kept from before
  // (2026-11-30) also kept in a cookie for this site: seen live, the phone came back here in a place where the saved copy
  // was missing (iPhone's in-app browser bar showing), and it said "Set up Playpen on this phone" to a phone that was set up
  var BUNDLE = /^pp-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{16,}$/;
  function cookieBundle() { var m = document.cookie.match(/(?:^|;\s*)pp_bundle=([^;]+)/); return m && BUNDLE.test(m[1]) ? m[1] : null; }
  function keep(x) {
    try { localStorage.setItem('pp_bundle', x); } catch (e) {}
    try { document.cookie = 'pp_bundle=' + x + '; Path=/phone/; Max-Age=34560000; Secure; SameSite=Lax'; } catch (e) {}
  }
  var b = null;
  var h = location.hash.slice(1);
  if (BUNDLE.test(h)) b = h;
  else { try { b = localStorage.getItem('pp_bundle'); } catch (e) { b = null; } if (!b || !BUNDLE.test(b)) b = cookieBundle(); }
  if (b) keep(b);
  var parts = b ? b.split('.') : null;

  var standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent);

  // Android: an app added from here opens at this very address (with the #), so it is set up too. (iPhone saves the
  // address it is on by itself.)
  if (b && !ios) {
    try {
      var m = { name: 'Playpen', short_name: 'Playpen', start_url: SHELL + '#' + b, scope: SHELL, display: 'standalone', background_color: '#111111', theme_color: '#111111',
        icons: [{ src: SHELL + 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: SHELL + 'icon-512.png', sizes: '512x512', type: 'image/png' }] };
      var l = document.createElement('link'); l.rel = 'manifest';
      l.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify(m));
      document.head.appendChild(l);
    } catch (e) {}
  }
  if ('serviceWorker' in navigator) { try { navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {} }

  function show(id) { ['v-setup', 'v-install', 'v-finding', 'v-off'].forEach(function (v) { $(v).classList.toggle('on', v === id); }); }
  var offShown = false;

  // ---- unlocking the address (WebCrypto; this page is https)
  function bytes(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function unlock(sealed) {
    var buf = bytes(sealed);
    return crypto.subtle.importKey('raw', bytes(parts[1]), 'AES-GCM', false, ['decrypt'])
      .then(function (key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12)); })
      .then(function (plain) { return JSON.parse(new TextDecoder().decode(plain)); });
  }
  function timed(url, ms) {
    var ac = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { try { if (ac) ac.abort(); } catch (e) {} }, ms);
    return fetch(url, { cache: 'no-store', signal: ac ? ac.signal : undefined }).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }
  // the newest addresses the computer left (newest first)
  function addresses() {
    return timed(RELAY + encodeURIComponent(parts[0]) + '/json?poll=1&since=12h', 10000)
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (text) {
        var msgs = String(text || '').split('\n').map(function (line) { try { return JSON.parse(line); } catch (e) { return null; } })
          .filter(function (x) { return x && x.event === 'message' && typeof x.message === 'string'; })
          .sort(function (a, c) { return c.time - a.time; }).slice(0, 5);
        return Promise.all(msgs.map(function (x) { return unlock(x.message).catch(function () { return null; }); }));
      })
      .then(function (list) {
        var seen = {};
        return list.filter(function (x) { return x && typeof x.url === 'string' && TUNNEL.test(x.url) && !seen[x.url] && (seen[x.url] = true); })
          .map(function (x) { return x.url; });
      });
  }
  // the computer answers: null = no; else where to open Playpen. (2026-11-30) Always the secure tunnel address, at home
  // too: only a secure page can keep the helper that, when the computer is off and the phone reopens the page, sends it
  // back here instead of Safari's "server can't be found". The home address (plain http) could not. Measured: about
  // 0.1 s more per request than the home Wi-Fi. Playing a game still opens on the home Wi-Fi (the computer decides).
  // (2026-11-30) and whether it can be shown inside this app (embed: Playpen from 2026-11-30 on)
  function answers(url) {
    return timed(url + '/api/remote/ping', 6000).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && j.ok && j.playpen ? { url: url, embed: !!j.embed } : null; }, function () { return null; });
  }
  function go(to) {
    var q = new URLSearchParams(); q.set('r', parts[2]); q.set('home', SHELL + '#' + b);
    if (to.embed) return inside(to.url, q);
    // an older Playpen on the computer: open it the old way (leaves this app)
    location.replace(to.url + '/remote#' + q.toString());
  }

  // ---- (2026-11-30) Playpen shown INSIDE this app. Opening the computer's address in its place made iPhone show it in
  // its in-app browser (another site than the home-screen app's), and when the computer was off and the phone came back,
  // that browser had lost the phone's setup and said "Set up Playpen on this phone". Inside a frame the phone never
  // leaves this app: when the computer goes, the frame goes, and this app shows its own screen and finds it again.
  var frame = $('app'), frameUrl = '', frameReady = false, readyTimer = 0, liveTimer = 0, liveFails = 0;
  function savedRoute() { try { var x = localStorage.getItem('pp_route') || ''; return /^chat\/[A-Za-z0-9_.-]+$/.test(x) ? x : ''; } catch (e) { return ''; } }
  function inside(url, q) {
    q.set('embed', '1');
    var to = savedRoute(); if (to) q.set('to', to);
    frameUrl = url; frameReady = false;
    clearTimeout(readyTimer);
    readyTimer = setTimeout(function () { if (!frameReady) lost(); }, 25000);   // never stuck on "Finding" with a page that never came
    frame.src = url + '/remote#' + q.toString();
  }
  function showApp() {
    frameReady = true; clearTimeout(readyTimer);
    offShown = false;
    document.body.classList.add('in-app');
    show(null);
    frame.hidden = false;
    try { if (window.PNGame && window.PNGame.running()) window.PNGame.stop(); } catch (e) {}
    fit();
    clearInterval(liveTimer); liveFails = 0;
    liveTimer = setInterval(checkLive, 20000);
  }
  function closeApp() {
    clearInterval(liveTimer); clearTimeout(readyTimer);
    frameReady = false; frameUrl = '';
    frame.hidden = true;
    try { frame.src = 'about:blank'; } catch (e) {}
    document.body.classList.remove('in-app');
  }
  // the computer went away (off, asleep, Playpen closed, or a new address after a restart): this app's own screen, then
  // look for it again
  function lost() {
    closeApp();
    offShown = true; show('v-off');
    $('off-title').textContent = "Can't reach your computer"; $('off-text').hidden = false; $('retry').hidden = false; $('back').hidden = true;
    try { if (window.PNGame && !window.PNGame.running()) window.PNGame.start($('game')); } catch (e) {}
    tries = 0; last = [];
    clearTimeout(timer); timer = setTimeout(find, 3000);
  }
  // the computer no longer knows this phone (its away key was replaced, or the phone disconnected there)
  function needsSetup() {
    closeApp();
    $('setup-title').textContent = 'Set this phone up again';
    $('setup-text').textContent = 'Your computer no longer knows this phone. On your computer, open Playpen, click your profile at the bottom of the sidebar, and scan the code under Your phone.';
    show('v-setup');
    try { if (window.PNGame && !window.PNGame.running()) window.PNGame.start($('game-setup')); } catch (e) {}
  }
  function checkLive() {
    if (!frameUrl || !frameReady) return;
    answers(frameUrl).then(function (ok) {
      if (!frameUrl) return;
      if (ok) { liveFails = 0; return; }
      if (++liveFails >= 2) lost();
    });
  }
  window.addEventListener('message', function (e) {
    if (!frameUrl || e.origin !== frameUrl || e.source !== frame.contentWindow) return;   // only the computer's own page
    var d = e.data || {};
    if (d.pp === 'ready') showApp();
    if ((d.pp === 'ready' || d.pp === 'route') && typeof d.path === 'string') {
      var m = /^\/(chat\/[A-Za-z0-9_.-]+)$/.exec(d.path);
      try { if (m) localStorage.setItem('pp_route', m[1]); else if (d.path === '/') localStorage.removeItem('pp_route'); } catch (x) {}
    }
    if (d.pp === 'lost') lost();
    if (d.pp === 'setup') needsSetup();
  });
  // the frame fills the screen between the phone's notch and home bar, and shrinks above the keyboard
  function fit() {
    if (frame.hidden) return;
    var vv = window.visualViewport;
    if (vv) { frame.style.height = Math.max(200, vv.height - frame.getBoundingClientRect().top + vv.offsetTop) + 'px'; window.scrollTo(0, 0); }
    else frame.style.height = '';
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
  window.addEventListener('resize', fit);

  // ---- finding the computer, and the off screen while it can't be found
  var last = [], tries = 0, timer = 0;
  function find() {
    clearTimeout(timer);
    tries++;
    var relook = !last.length || tries % 6 === 1;   // the mailbox every ~30 s; the last address every 5 s
    (relook ? addresses().catch(function () { return last; }) : Promise.resolve(last)).then(function (list) {
      last = list;
      var i = 0;
      (function next() {
        if (i >= list.length) return notFound();
        var url = list[i++];
        answers(url).then(function (to) { if (to) found(to); else next(); });
      })();
    });
  }
  function found(to) {
    try { localStorage.setItem('pp_found', parts[0]); } catch (e) {}
    var s =window.PNGame && window.PNGame._state ? window.PNGame._state() : null;
    if (offShown && s && s.mode === 'play') {
      // mid-game: never pulled away; a button says the computer is back
      $('off-title').textContent = 'Your computer is back'; $('off-text').hidden = true; $('retry').hidden = true;
      var back = $('back'); back.hidden = false; back.onclick = function () { back.hidden = true; show('v-finding'); go(to); };
      return;
    }
    show('v-finding');
    go(to);
  }
  var started = Date.now();
  function notFound() {
    // just set up: the computer may still be starting its connection (the first time it also gets Cloudflare's program),
    // so for a while this keeps looking instead of saying the computer is off
    var everFound = false; try { everFound = localStorage.getItem('pp_found') === parts[0]; } catch (e) {}
    if (!offShown && !everFound && Date.now() - started < 120000) {
      $('find-note').textContent = 'Your computer is getting ready. This takes a minute the first time.';
      timer = setTimeout(find, 4000);
      return;
    }
    if (!offShown) {
      offShown = true; show('v-off');
      try { if (window.PNGame && !window.PNGame.running()) window.PNGame.start($('game')); } catch (e) {}
    }
    timer = setTimeout(find, 5000);
  }
  $('retry').onclick = function () { $('retry').textContent = 'Checking…'; tries = 0; last = []; find(); setTimeout(function () { $('retry').textContent = 'Try again'; }, 2500); };
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !parts) return;
    if (offShown) { tries = 0; find(); }
    else if (frameReady) { liveFails = 1; checkLive(); }   // back from the background: is the computer still there? (one miss is enough)
  });
  window.addEventListener('online', function () { if (parts && offShown) { tries = 0; find(); } });

  // ---- start
  // back=1: Playpen lost the computer and sent the phone back here: look for it at once
  var back = /[?&]back=1/.test(location.search);
  if (!parts || parts.length !== 3) {
    // a phone that WAS set up (sent back here by Playpen, or from the computer's address) is never told to set up from
    // scratch: its home-screen icon still has everything
    if (back || /\.trycloudflare\.com/.test(document.referrer || '')) {
      $('setup-title').textContent = 'Open Playpen from your home screen';
      $('setup-text').textContent = 'This page lost track of your computer. Close it and open Playpen from its icon on your home screen; it reconnects by itself. If that icon says the same, scan the code again: on your computer, open Playpen, click your profile, then Your phone.';
    }
    show('v-setup');
    try { if (window.PNGame && !window.PNGame.running()) window.PNGame.start($('game-setup')); } catch (e) {}
    return;
  }
  var seen = false; try { seen = localStorage.getItem('pp_install_seen') === h; localStorage.setItem('pp_install_seen', h); } catch (e) {}
  if (!standalone && h && !back && !seen) {
    // just scanned (the first time for this code): add it to the home screen first (or open it right away)
    $('how').textContent = ios ? 'Tap the Share button at the bottom of Safari, then Add to Home Screen.' : /Android/.test(navigator.userAgent) ? 'Tap the browser menu (the three dots), then Add to Home screen or Install app.' : $('how').textContent;
    show('v-install');
    $('open-now').onclick = function () { show('v-finding'); find(); };
    return;
  }
  show('v-finding');
  find();
})();
