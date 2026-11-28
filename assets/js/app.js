/*
 * looksy — interface.
 * Sections: Muse (+ lookbook) → Edit (swipe deck) → Atelier (builder) → Wardrobe → Stores → Sources,
 * plus My jams, the piece sheet, the score explainer and the account sheet.
 */
(function () {
  var D = window.LOOKSY_DATA, E = window.LooksyEngine, P = window.LooksyPlaces, A = window.LooksyAccount;
  var LB = window.LOOKSY_LOOKBOOK || [];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ---------- persistence ----------
  var KEY = "looksy:v2";
  var DEFAULT_JAMS = { wear: "all", budget: 300, ecoMin: 0, styles: [], brands: [], size: "M", shoe: "40", fit: "Regular", avoid: [] };
  var store = { jams: clone(DEFAULT_JAMS), jamsAt: 0, taste: {}, wardrobe: [], seen: {}, kept: 0, passed: 0, hits: 0, origin: null, consent: null };
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved) { store = Object.assign(store, saved); store.jams = Object.assign(clone(DEFAULT_JAMS), saved.jams); }
  } catch (e) { /* private mode — run without memory */ }
  store.wardrobe = store.wardrobe.filter(function (w) { return w.ids.every(function (id) { return E.byId[id]; }); });
  // What follows the visitor to other devices when they sign in. Location is deliberately left out.
  function progress() {
    return { jams: store.jams, jamsAt: store.jamsAt, taste: store.taste, wardrobe: store.wardrobe, seen: store.seen, kept: store.kept, passed: store.passed, hits: store.hits };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
    A.push(progress());
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // ---------- session state ----------
  var state = {
    deck: [], muse: null, museImage: null, museText: null, musePreset: null, musePhoto: null,
    builder: {}, cat: "all", shown: 12, shoppingFor: null, origin: store.origin, stores: [], activeStore: null,
    looks: {}
  };
  // The visitor's preferences plus what's buyable around them (brand → nearest store, in km).
  function jams() { return Object.assign({}, store.jams, { near: state.near || null }); }
  function availability(it) {
    if (!state.near) return "";
    var km = state.near[it.brand];
    // Brands the store map doesn't cover yet are unknown, not "online only".
    if (km == null && state.covered && state.covered.indexOf(it.brand) === -1) return "";
    return km != null
      ? '<span class="avail in" title="' + esc(it.brand) + ' has a store ' + km.toFixed(1) + ' km from you. Check stock before you go.">In store · ' + (km < 1 ? Math.round(km * 1000) + " m" : km.toFixed(1) + " km") + "</span>"
      : '<span class="avail online" title="No ' + esc(it.brand) + ' store within 12 km. Buy it on the brand\'s website.">Online only</span>';
  }

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var SYM = { EUR: "€", GBP: "£", USD: "$" };
  function money(n, cur) { return (SYM[cur || "EUR"] || cur + " ") + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, ""); }
  function eur(n) { return money(n, "EUR"); }
  function shortDate(iso) {
    try { return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }); } catch (e) { return iso; }
  }
  function fmtDate(iso) {
    try { return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); } catch (e) { return iso; }
  }
  // Current price, the sale it's on, and how it moved since looksy last checked the brand's site.
  function price(it, opts) {
    opts = opts || {};
    var html = it.approx ? "≈" + eur(it.price) + '<span class="approx">(' + money(it.listPrice, it.currency) + ")</span>" : eur(it.price);
    if (it.regular) html += ' <s class="was">' + money(it.regular, it.currency) + '</s><span class="sale">−' + Math.round((1 - it.listPrice / it.regular) * 100) + "%</span>";
    if (it.change && opts.change !== false) {
      var d = it.change.to - it.change.from;
      html += ' <span class="delta ' + (d < 0 ? "down" : "up") + '" title="Was ' + money(it.change.from, it.currency) + " until " + fmtDate(it.change.date) + '">' +
        (d < 0 ? "↓ " : "↑ ") + money(Math.abs(d), it.currency) + " since " + shortDate(it.change.date) + "</span>";
    }
    if (it.available === false) html += ' <span class="delta gone">sold out online</span>';
    return html;
  }
  function total(s) { return (s.approx ? "≈" : "") + eur(s.price); }
  function domain(url) { try { return new URL(url).hostname.replace(/^www2?\./, ""); } catch (e) { return ""; } }
  var LEAF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 4C9 4 4 10 4 17c0 1 .1 2 .3 3C6 13 11 9.5 16 8c-4 2.5-8 6.5-9.6 12 1 .3 2 .4 3 .4C17 20.4 20 13 20 4z"/></svg>';
  var VENN = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="9" cy="9.5" r="5.5"/><circle cx="15" cy="9.5" r="5.5"/><circle cx="12" cy="14.8" r="5.5"/></g></svg>';
  function eco(score) {
    var lv = E.ecoLevel(score);
    return '<span class="eco ' + lv.id + '" title="Sustainability ' + score + "% · " + lv.label + '">' + LEAF + score + "%</span>";
  }
  function vers(pct) { return '<span class="mark vers" title="Versatility ' + pct + '%">' + VENN + pct + "%</span>"; }
  function marks(ecoScore, versPct, spec) {
    return '<span class="marks">' + vers(versPct) + eco(ecoScore) +
      '<button class="info-btn" type="button" data-info="' + spec + '" aria-label="What do these scores mean?">i</button></span>';
  }
  var toastTimer;
  function toast(msg) {
    var t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2800);
  }
  function img(item) { return '<img src="' + item.img + '" alt="' + esc(item.brand + " " + item.name) + '" loading="lazy" decoding="async" draggable="false">'; }
  function tile(item, opts) {
    opts = opts || {};
    return '<div class="tile" data-piece="' + item.id + '">' + img(item) +
      (opts.badge ? '<span class="vers-badge">' + vers(E.versatility(item).pct) + "</span>" : "") +
      (opts.site ? '<span class="site">' + esc(item.brand) + "</span>" : "") +
      (opts.caption ? '<span class="cap"><b>' + esc(item.name) + "</b>" + esc(item.brand) + "</span>" : "") +
      "</div>";
  }
  function stat(label, value) { return '<div class="stat"><span>' + label + "</span><strong>" + value + "</strong></div>"; }
  var GREENER_BELOW = 60;
  function greenerBtn(look) {
    return look.stats.eco < GREENER_BELOW ? '<button class="greener-btn" type="button" data-greener="' + look.key + '">' + LEAF + "More sustainable</button>" : "";
  }
  function lookStats(look) {
    state.looks[look.key] = look;
    return '<div class="look-stats">' + stat("Total", total(look.stats)) +
      '<div class="stat marks-stat">' + marks(look.stats.eco, look.stats.vers, "look:" + look.key) + "</div></div>" + greenerBtn(look);
  }
  function inWardrobe(key) { return store.wardrobe.some(function (w) { return w.key === key; }); }
  function addToWardrobe(look, source) {
    if (inWardrobe(look.key)) return false;
    store.wardrobe.unshift({ key: look.key, ids: look.ids, source: source, at: Date.now() });
    save(); renderWardrobe(); renderShoppingFor();
    return true;
  }
  function scrollToId(id) { var el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: "smooth" }); }
  function uniqueBrands(items) {
    return items.map(function (i) { return i.brand; }).filter(function (b, i, a) { return a.indexOf(b) === i; });
  }
  function closeOnBackdrop(dlg) {
    dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
  }

  // ---------- hero: an endless, never-repeating parade of outfits ----------
  // Every outfit shown is remembered, so each visit (and each reload) continues with looks not seen before.
  var HERO_KEY = "looksy:hero-seen", HERO_EVERY = 8000, HERO_FADE = 1600, HERO_STAGGER = 260;
  var heroSeen = {}, heroTimer = null, heroPaused = false;
  try { (JSON.parse(localStorage.getItem(HERO_KEY) || "[]")).forEach(function (k) { heroSeen[k] = 1; }); } catch (e) {}
  function rememberHero(key) {
    heroSeen[key] = 1;
    try {
      var keys = Object.keys(heroSeen);
      localStorage.setItem(HERO_KEY, JSON.stringify(keys.slice(-3000)));
    } catch (e) {}
  }
  function heroLook() {
    var opts = { jams: { wear: store.jams.wear }, seen: heroSeen, count: 8 };
    var looks = E.generate(opts);
    if (!looks.length) { heroSeen = {}; looks = E.generate({ jams: opts.jams, count: 8 }); } // every combination seen: start a new cycle
    var look = looks[Math.floor(Math.random() * looks.length)];
    if (look) rememberHero(look.key);
    return look;
  }
  function heroCaption(look) {
    return "<b>" + esc(look.name) + "</b> · " + esc(uniqueBrands(look.items).join(", ")) + " · " + total(look.stats);
  }
  // Four frames stay put (and keep drifting); inside each, the next piece fades in over the last one,
  // one frame after another, so the change reads as a single slow wave instead of a cut.
  function heroFrames() {
    var stage = $("#heroStage");
    if (!stage.children.length) {
      stage.innerHTML = [0, 1, 2, 3].map(function (i) { return '<div class="float" style="--i:' + i + '"></div>'; }).join("");
    }
    return $$(".float", stage);
  }
  function crossfade(box, html) {
    var next = document.createElement("div");
    next.className = "layer incoming";
    next.innerHTML = html;
    box.appendChild(next);
    requestAnimationFrame(function () { requestAnimationFrame(function () { next.classList.remove("incoming"); }); });
    $$(".layer", box).forEach(function (old) {
      if (old === next) return;
      old.classList.add("outgoing");
      setTimeout(function () { old.remove(); }, HERO_FADE + 400);
    });
  }
  function showHero(look, animate) {
    if (!look) return;
    var frames = heroFrames(), items = look.items.slice(0, 4);
    var paint = function () {
      frames.forEach(function (box, i) {
        var it = items[i];
        box.dataset.piece = it ? it.id : "";
        box.title = it ? it.brand + " · " + it.name : "";
        box.classList.toggle("empty", !it);
        var html = it ? img(it).replace(' loading="lazy"', "") : "";
        if (!animate) { box.innerHTML = '<div class="layer">' + html + "</div>"; return; }
        setTimeout(function () { crossfade(box, html); }, i * HERO_STAGGER);
      });
      var cap = $("#heroLook");
      if (!animate) { cap.innerHTML = '<span class="layer">' + heroCaption(look) + "</span>"; return; }
      setTimeout(function () { crossfade(cap, heroCaption(look)); }, 2 * HERO_STAGGER);
    };
    if (!animate) { paint(); return; }
    // Preload the next pieces so a frame never fades into a half-loaded image.
    Promise.all(items.map(function (it) {
      return new Promise(function (res) { var im = new Image(); im.onload = im.onerror = res; im.src = it.img; });
    })).then(paint);
  }
  function startHero() {
    showHero(heroLook(), false);
    var art = $("#heroArt");
    art.addEventListener("mouseenter", function () { heroPaused = true; });
    art.addEventListener("mouseleave", function () { heroPaused = false; });
    $("#heroStage").addEventListener("click", function (e) { var f = e.target.closest("[data-piece]"); if (f && f.dataset.piece) openPiece(f.dataset.piece); });
    heroTimer = setInterval(function () {
      if (!document.hidden && !heroPaused) showHero(heroLook(), true);
    }, HERO_EVERY);
  }
  function renderFacts() {
    $("#factPieces").textContent = D.items.length;
    $("#factBrands").textContent = D.brands.length;
    $("#factStores").textContent = D.storeBrands.length;
    $("#factUpdated").textContent = "Catalogue updated " + fmtDate(D.updated) + ", prices last checked " + fmtDate(D.pricesChecked || D.updated) + ".";
  }
  function setStoreFact(count, place) {
    $("#factStores").textContent = count;
    $("#factStoresLabel").textContent = "stores found within 12 km of " + place;
  }

  // ---------- muse ----------
  function combineMuse() {
    var palette = [], styles = [];
    [state.museImage, state.museText, state.musePreset].forEach(function (m) {
      if (!m) return;
      m.palette.forEach(function (p) { if (palette.length < 6) palette.push(p); });
      m.styles.forEach(function (s) { if (styles.indexOf(s) === -1) styles.push(s); });
    });
    state.muse = palette.length || styles.length ? { palette: palette, styles: styles } : null;
    $("#museRead").hidden = !state.muse;
    if (state.muse) {
      $("#musePalette").innerHTML = palette.map(function (h) { return '<i style="background:' + h + '" title="' + h + '"></i>'; }).join("");
      $("#museStyles").innerHTML = styles.map(function (s) { return '<span class="chip tag love">' + s + "</span>"; }).join("");
    }
  }
  function setMuseImage(src, credit, photo) {
    var im = $("#musePreview");
    state.musePhoto = photo || null;
    im.crossOrigin = /^https?:/.test(src) ? "anonymous" : null; // remote photos need CORS to be read; local ones must not ask for it
    im.onload = function () {
      var read = null;
      try { read = E.readImage(im); } catch (err) { /* a cross-origin image without CORS can't be read */ }
      if (photo && photo.styles && photo.styles.length) {
        read = read || { palette: [], styles: [] };
        read.styles = photo.styles.concat(read.styles.filter(function (s) { return photo.styles.indexOf(s) === -1; })).slice(0, 3);
        if (photo.palette && photo.palette.length) read.palette = photo.palette.concat(read.palette).slice(0, 5);
      }
      state.museImage = read;
      combineMuse();
    };
    im.src = src;
    $("#museCredit").innerHTML = credit || "";
    $("#museFigure").hidden = false; $("#dropEmpty").hidden = true;
    $("#moreLikeThis").hidden = !photo;
  }
  function clearMuseImage() {
    state.museImage = null; state.musePhoto = null;
    $("#museFigure").hidden = true; $("#dropEmpty").hidden = false; $("#museFile").value = "";
  }
  function credit(photo) {
    return "Photo: " + esc(photo.author || "unknown") + " · " +
      (photo.license_url ? '<a href="' + esc(photo.license_url) + '" target="_blank" rel="noopener">' + esc(photo.license) + "</a>" : esc(photo.license || "")) +
      ' · <a href="' + esc(photo.page) + '" target="_blank" rel="noopener">source ↗</a>';
  }
  function initMuse() {
    $("#musePresets").innerHTML = D.muses.map(function (m) {
      return '<button type="button" class="chip" data-muse="' + m.id + '" aria-pressed="false">' + esc(m.label) + "</button>";
    }).join("");
    $("#musePresets").addEventListener("click", function (e) {
      var b = e.target.closest("[data-muse]"); if (!b) return;
      var on = b.getAttribute("aria-pressed") !== "true";
      $$("#musePresets .chip").forEach(function (c) { c.setAttribute("aria-pressed", "false"); });
      if (on) {
        var m = D.muses.filter(function (x) { return x.id === b.dataset.muse; })[0];
        b.setAttribute("aria-pressed", "true");
        state.musePreset = { palette: m.palette, styles: m.styles };
        $("#museText").value = m.text; state.museText = null;
      } else state.musePreset = null;
      combineMuse();
    });
    var timer;
    $("#museText").addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var v = $("#museText").value.trim();
        state.museText = v ? E.readText(v) : null;
        combineMuse();
      }, 250);
    });
    var drop = $("#drop");
    $("#uploadMuse").addEventListener("click", function () { $("#museFile").click(); });
    $("#changeMuse").addEventListener("click", clearMuseImage);
    $("#openLookbook").addEventListener("click", function () { openLookbook("browse"); });
    $("#moreLikeThis").addEventListener("click", function () { openLookbook("similar"); });
    $("#museFile").addEventListener("change", function (e) { if (e.target.files[0]) readFile(e.target.files[0]); });
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
    drop.addEventListener("drop", function (e) { var f = e.dataTransfer.files[0]; if (f && /^image\//.test(f.type)) readFile(f); });
    $("#conjure").addEventListener("click", function () {
      combineMuse();
      state.deck = []; fillDeck(); renderDeck();
      toast(state.muse ? "Your muse has been read: fresh looks are in the Edit" : "Fresh looks, curated from your taste");
      scrollToId("edit");
    });
    $("#clearMuse").addEventListener("click", function () {
      state.museText = state.musePreset = null;
      clearMuseImage();
      $("#museText").value = "";
      $$("#musePresets .chip").forEach(function (c) { c.setAttribute("aria-pressed", "false"); });
      combineMuse();
    });
  }
  function readFile(file) {
    var reader = new FileReader();
    reader.onload = function () { setMuseImage(reader.result, "Your photo · stays on this device", null); };
    reader.readAsDataURL(file);
  }

  // ---------- lookbook: trends, icons, street style, classics ----------
  var ICONS = window.LOOKSY_ICONS || [], TRENDS = window.LOOKSY_TRENDS || [];
  var LB_TABS = [["trending", "Trending now"], ["icons", "Icons"], ["street", "Street style"], ["classics", "All-time classics"]];
  var LB_STYLES = ["all", "minimal", "classic", "street", "romantic", "boho", "sporty", "edgy"];
  var ROLES = [["all", "Everyone"], ["celebrity", "Celebrities"], ["influencer", "Influencers"], ["icon", "Style icons"]];
  var ROLE_LABEL = { celebrity: "Celebrity", influencer: "Influencer", icon: "Style icon" };
  state.lb = { tab: "trending", style: "all", role: "all", view: null, live: [] };

  function rgbDist(a, b) {
    var x = window.LooksyColor.hexToRgb(a), y = window.LooksyColor.hexToRgb(b);
    return Math.sqrt(Math.pow(x[0] - y[0], 2) + Math.pow(x[1] - y[1], 2) + Math.pow(x[2] - y[2], 2));
  }
  function paletteSim(a, b) {
    if (!a || !b || !a.length || !b.length) return 0.5;
    return a.reduce(function (s, h) {
      var d = Math.min.apply(null, b.map(function (k) { return rgbDist(h, k); }));
      return s + Math.max(0, 1 - d / 180);
    }, 0) / a.length;
  }
  function similarity(p, q) {
    var ps = p.styles || [], qs = q.styles || [];
    var shared = ps.filter(function (s) { return qs.indexOf(s) > -1; }).length;
    var styleSim = ps.length && qs.length ? shared / Math.max(ps.length, qs.length) : 0.4;
    return 0.5 * styleSim + 0.5 * paletteSim(p.palette, q.palette);
  }

  // "Get the look": turn signature pieces ("oversized blazer", "straight-leg jeans") into catalogue pieces.
  var PIECE_TYPES = {
    jeans: ["jeans"], denim: ["jeans", "jacket"], trousers: ["trousers"], pants: ["trousers"], slacks: ["trousers"], chinos: ["trousers"],
    joggers: ["trousers"], cargo: ["trousers"], shorts: ["shorts"], skirt: ["skirt"], miniskirt: ["skirt"], dress: ["dress"], gown: ["dress"],
    tee: ["tee"], "t-shirt": ["tee"], tank: ["tee"], top: ["tee", "shirt"], shirt: ["shirt"], blouse: ["shirt"], polo: ["tee", "shirt"],
    knit: ["knit"], knitwear: ["knit"], sweater: ["knit"], jumper: ["knit"], cardigan: ["knit"], turtleneck: ["knit"], hoodie: ["hoodie"],
    sweatshirt: ["hoodie"], blazer: ["blazer"], suit: ["blazer", "trousers"], coat: ["coat"], trench: ["coat"], overcoat: ["coat"],
    jacket: ["jacket"], bomber: ["jacket"], parka: ["coat", "jacket"], puffer: ["jacket", "coat"], vest: ["jacket"],
    loafers: ["shoes"], heels: ["shoes"], pumps: ["shoes"], flats: ["shoes"], shoes: ["shoes"], sandals: ["shoes"], mules: ["shoes"],
    sneakers: ["sneakers"], trainers: ["sneakers"], boots: ["boots"], bag: ["bag"], tote: ["bag"], handbag: ["bag"],
    cap: ["cap"], beanie: ["cap"], hat: ["cap"], scarf: ["scarf"], belt: ["belt"]
  };
  function getTheLook(pieces, palette, styles) {
    var used = {}, out = [];
    (pieces || []).forEach(function (phrase) {
      var words = phrase.toLowerCase().replace(/[^a-z\- ]/g, " ").split(/\s+/).filter(Boolean);
      var types = [];
      words.forEach(function (w) { (PIECE_TYPES[w] || PIECE_TYPES[w.replace(/s$/, "")] || []).forEach(function (t) { if (types.indexOf(t) === -1) types.push(t); }); });
      if (!types.length) return;
      var best = D.items.filter(function (i) { return types.indexOf(i.type) > -1 && !used[i.id] && E.allowed(i, jams()); }).map(function (i) {
        var name = (i.name + " " + i.color).toLowerCase();
        var hits = words.filter(function (w) { return w.length > 3 && name.indexOf(w) > -1; }).length;
        var colour = palette && palette.length ? Math.max.apply(null, palette.map(function (h) { return Math.max(0, 1 - rgbDist(h, i.hex) / 180); })) : 0.5;
        var style = (styles || []).filter(function (s) { return i.styles.indexOf(s) > -1; }).length ? 1 : 0;
        return { i: i, s: 0.4 * Math.min(1, hits / 2) + 0.4 * colour + 0.2 * style };
      }).sort(function (a, b) { return b.s - a.s; })[0];
      if (best) { used[best.i.id] = 1; out.push(best.i); }
    });
    return out.slice(0, 6);
  }
  function lookToBuilder(items) {
    var wearer = null;
    state.builder = {};
    items.forEach(function (it) {
      if (wearer && it.gender && it.gender !== "unisex" && it.gender !== wearer) return;
      if (it.cat === "dress" && (state.builder.top || state.builder.bottom)) return;
      if ((it.cat === "top" || it.cat === "bottom") && state.builder.dress) return;
      if (state.builder[it.cat]) return;
      state.builder[it.cat] = it.id;
      if (it.gender && it.gender !== "unisex") wearer = wearer || it.gender;
    });
    renderBuilder(); renderCatalogue();
  }
  function museFrom(src, palette, styles, pieces, creditHtml, id) {
    var photo = { id: id, palette: palette || [], styles: styles || [], pieces: pieces || [] };
    if (src) setMuseImage(src, creditHtml, photo);
    else { state.musePreset = { palette: palette || [], styles: styles || [] }; combineMuse(); }
  }

  // ---------- cards ----------
  function photoCard(p, score) {
    return '<figure class="lb-card" data-lb="' + esc(p.id) + '" tabindex="0">' +
      '<div class="lb-img"><img src="' + esc(p.img || p.thumb) + '" alt="' + esc(p.caption || p.title) + '" loading="lazy"' + (p.img ? "" : ' crossorigin="anonymous"') + "></div>" +
      "<figcaption><span>" + esc(p.caption || p.title) + "</span>" +
      (score != null ? '<b class="lb-match">' + Math.round(score * 100) + "% alike</b>" : "") +
      ((p.styles || []).length ? "<em>" + esc(p.styles.join(" · ")) + "</em>" : "") + "</figcaption></figure>";
  }
  function personCard(person) {
    var ph = person.photos && person.photos[0];
    return '<figure class="lb-card person" data-person="' + esc(person.id) + '" tabindex="0">' +
      '<div class="lb-img">' + (ph ? '<img src="' + esc(ph.img) + '" alt="' + esc(person.name) + '" loading="lazy">' : "") +
        '<span class="role ' + person.role + '">' + (ROLE_LABEL[person.role] || "") + "</span></div>" +
      "<figcaption><b>" + esc(person.name) + "</b><span>" + esc(person.known_for || "") + "</span></figcaption></figure>";
  }
  function paletteBar(pal) {
    return '<div class="pal-bar">' + (pal || []).map(function (h) { return '<i style="background:' + esc(h) + '"></i>'; }).join("") + "</div>";
  }
  function trendCard(t) {
    return '<article class="lb-card trend" data-trend="' + esc(t.id) + '" tabindex="0">' + paletteBar(t.palette) +
      '<div class="trend-body"><span class="role ' + (t.kind === "viral" ? "viral" : "icon") + '">' + (t.kind === "viral" ? "Trending" : "Classic") + "</span>" +
      "<h4>" + esc(t.name) + "</h4><p>" + esc(t.summary) + "</p>" +
      '<div class="chips small">' + (t.pieces || []).slice(0, 3).map(function (p) { return '<span class="chip tag">' + esc(p) + "</span>"; }).join("") + "</div></div></article>";
  }
  function grid(html, cls) { return '<div class="lb-grid ' + (cls || "") + '">' + html + "</div>"; }
  function chipsRow(list, current, attr) {
    return '<div class="chips small lb-filter">' + list.map(function (x) {
      var id = x[0] || x, label = x[1] || (x === "all" ? "All looks" : x);
      return '<button type="button" class="chip" ' + attr + '="' + id + '" aria-pressed="' + (current === id) + '">' + esc(label) + "</button>";
    }).join("") + "</div>";
  }
  function shopRow(items, title) {
    if (!items.length) return "";
    return '<section class="lb-sec"><h3>' + title + '</h3><div class="shop-row">' + items.map(function (it) {
      return '<div class="shop-item">' + tile(it, { site: true }) + "<b>" + esc(it.name) + "</b><span>" + esc(it.brand) + " · " + price(it, { change: false }) + "</span></div>";
    }).join("") + "</div></section>";
  }
  function sourcesLine(srcs) {
    return (srcs || []).length ? '<p class="sources-line">Sources: ' + srcs.map(function (s) {
      return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + "</a>" + (s.date ? " (" + esc(s.date) + ")" : "");
    }).join(" · ") + "</p>" : "";
  }

  // ---------- views ----------
  function viewPerson(person) {
    var look = getTheLook(person.signature_pieces, person.palette, person.styles);
    state.lb.current = { look: look, person: person };
    return '<button class="btn btn-link back" type="button" data-back>← Back</button>' +
      '<header class="profile"><div><span class="role ' + person.role + '">' + (ROLE_LABEL[person.role] || "") + "</span>" +
        "<h2>" + esc(person.name) + "</h2><p class=\"muted\">" + esc(person.known_for || "") + "</p></div>" + paletteBar(person.palette) + "</header>" +
      "<p class=\"profile-summary\">" + esc(person.summary || "") + "</p>" +
      '<section class="lb-sec"><h3>What they wear most</h3><div class="chips">' + (person.signature_pieces || []).map(function (p) { return '<span class="chip tag love">' + esc(p) + "</span>"; }).join("") + "</div></section>" +
      '<section class="lb-sec"><h3>Iconic looks</h3>' + grid((person.photos || []).map(function (ph, i) {
        return '<figure class="lb-card"><div class="lb-img"><img src="' + esc(ph.img) + '" alt="' + esc(person.name + " · " + (ph.caption || "")) + '" loading="lazy"></div>' +
          "<figcaption><span>" + esc(ph.caption || "") + "</span><em>" + credit(ph) + "</em></figcaption></figure>";
      }).join(""), "photos") + "</section>" +
      shopRow(look, "Get the look") +
      '<div class="lb-actions"><button class="btn btn-sky" type="button" data-muse-person>Make ' + esc(person.name.split(" ")[0]) + " my muse</button>" +
        (look.length ? '<button class="btn btn-ghost" type="button" data-build>Build it in the Atelier</button>' : "") + "</div>" +
      sourcesLine(person.sources) +
      '<p class="muted small">looksy isn\'t affiliated with or endorsed by the people shown. Photos are from Wikimedia Commons under free licences.</p>';
  }
  function viewTrend(t) {
    var look = getTheLook(t.pieces, t.palette, t.styles);
    state.lb.current = { look: look, trend: t };
    var pins = (t.embeds || []).filter(function (e) { return e.platform === "pinterest"; });
    return '<button class="btn btn-link back" type="button" data-back>← Back</button>' +
      '<header class="profile"><div><span class="role ' + (t.kind === "viral" ? "viral" : "icon") + '">' + (t.kind === "viral" ? "Trending now" : "All-time classic") + "</span>" +
        "<h2>" + esc(t.name) + "</h2></div>" + paletteBar(t.palette) + "</header>" +
      '<p class="profile-summary">' + esc(t.summary) + "</p>" + (t.why ? '<p class="muted">' + esc(t.why) + "</p>" : "") +
      '<section class="lb-sec"><h3>Key pieces</h3><div class="chips">' + (t.pieces || []).map(function (p) { return '<span class="chip tag love">' + esc(p) + "</span>"; }).join("") + "</div></section>" +
      shopRow(look, "Shop the trend") +
      '<div class="lb-actions"><button class="btn btn-sky" type="button" data-muse-trend>Make it my muse</button>' +
        (look.length ? '<button class="btn btn-ghost" type="button" data-build>Build it in the Atelier</button>' : "") + "</div>" +
      (pins.length ? '<section class="lb-sec"><h3>Seen on Pinterest</h3><div class="pins">' + pins.map(function (p) {
        return '<div class="pin"><a data-pin-do="embedPin" data-pin-width="medium" href="' + esc(p.url) + '">' + esc(p.title || "View on Pinterest") + "</a></div>";
      }).join("") + "</div></section>" : "") +
      sourcesLine(t.sources);
  }
  function viewSimilar() {
    var me = state.musePhoto, pool = LB.concat([].concat.apply([], ICONS.map(function (p) { return (p.photos || []).map(function (ph, i) {
      return { id: p.id + "-" + i, img: ph.img, caption: p.name + (ph.caption ? " · " + ph.caption : ""), styles: p.styles, palette: p.palette, author: ph.author, license: ph.license, license_url: ph.license_url, page: ph.page };
    }); })));
    state.lb.pool = pool;
    var list = pool.filter(function (p) { return p.id !== me.id; }).map(function (p) { return { p: p, s: similarity(me, p) }; })
      .sort(function (a, b) { return b.s - a.s; }).slice(0, 12);
    return '<p class="lb-note">Closest to your muse in style and palette' + (state.lb.live.length ? ", plus more from Wikimedia Commons." : ". Searching Wikimedia Commons for more…") + "</p>" +
      grid(list.map(function (x) { return photoCard(x.p, x.s); }).join("") + state.lb.live.map(function (p) { return photoCard(p, p.score); }).join(""));
  }
  function viewSearch(q) {
    var s = q.toLowerCase();
    var people = ICONS.filter(function (p) { return (p.name + " " + (p.aliases || []).join(" ")).toLowerCase().indexOf(s) > -1; });
    var trends = TRENDS.filter(function (t) { return (t.name + " " + (t.pieces || []).join(" ") + " " + (t.styles || []).join(" ")).toLowerCase().indexOf(s) > -1; });
    var photos = LB.filter(function (p) { return ((p.caption || "") + " " + (p.pieces || []).join(" ") + " " + (p.styles || []).join(" ")).toLowerCase().indexOf(s) > -1; });
    if (people.length === 1 && !trends.length) return viewPerson(people[0]);
    var html = "";
    if (people.length) html += '<section class="lb-sec"><h3>People</h3>' + grid(people.map(personCard).join("")) + "</section>";
    if (trends.length) html += '<section class="lb-sec"><h3>Trends</h3>' + grid(trends.map(trendCard).join(""), "trends") + "</section>";
    if (photos.length) html += '<section class="lb-sec"><h3>Street style</h3>' + grid(photos.map(function (p) { return photoCard(p); }).join("")) + "</section>";
    html += '<section class="lb-sec"><h3>On Wikimedia Commons</h3>' + (state.lb.live.length ? grid(state.lb.live.map(function (p) { return photoCard(p); }).join(""))
      : '<p class="lb-note">' + (state.lb.searching ? "Searching freely licensed photos of “" + esc(q) + "”…" : (people.length + trends.length + photos.length ? "" : "We don't have a profile for “" + esc(q) + "” yet. ") +
        '<button class="btn btn-ghost small" type="button" data-live="' + esc(q) + '">Search Wikimedia Commons for “' + esc(q) + "”</button>") + "</p>") + "</section>";
    return '<button class="btn btn-link back" type="button" data-back>← Back</button>' + html;
  }
  function renderLookbook() {
    var v = state.lb.view, box = $("#lbView");
    $$("#lbTabs [data-tab]").forEach(function (b) { b.setAttribute("aria-selected", String(!v && b.dataset.tab === state.lb.tab)); });
    if (v && v.type === "person") box.innerHTML = viewPerson(ICONS.filter(function (p) { return p.id === v.id; })[0]);
    else if (v && v.type === "trend") box.innerHTML = viewTrend(TRENDS.filter(function (t) { return t.id === v.id; })[0]);
    else if (v && v.type === "similar") box.innerHTML = viewSimilar();
    else if (v && v.type === "search") box.innerHTML = viewSearch(v.q);
    else if (state.lb.tab === "trending") {
      box.innerHTML = '<p class="lb-note">What fashion press and social feeds are wearing this season. Tap a trend to shop it from the catalogue.</p>' +
        grid(TRENDS.filter(function (t) { return t.kind === "viral"; }).map(trendCard).join(""), "trends");
    } else if (state.lb.tab === "icons") {
      var people = ICONS.filter(function (p) { return state.lb.role === "all" || p.role === state.lb.role; });
      box.innerHTML = chipsRow(ROLES, state.lb.role, "data-role") + grid(people.map(personCard).join(""), "people");
    } else if (state.lb.tab === "street") {
      var list = LB.filter(function (p) { return state.lb.style === "all" || (p.styles || []).indexOf(state.lb.style) > -1; });
      box.innerHTML = chipsRow(LB_STYLES, state.lb.style, "data-lbstyle") + grid(list.map(function (p) { return photoCard(p); }).join(""));
    } else {
      box.innerHTML = '<section class="lb-sec"><h3>Looks that never date</h3>' + grid(TRENDS.filter(function (t) { return t.kind !== "viral"; }).map(trendCard).join(""), "trends") + "</section>" +
        '<section class="lb-sec"><h3>The icons behind them</h3>' + grid(ICONS.filter(function (p) { return p.era === "classic" || p.role === "icon"; }).map(personCard).join(""), "people") + "</section>";
    }
    box.scrollTop = 0;
    if ($(".pins", box)) loadPinterest();
  }
  var pinLoaded = false;
  function loadPinterest() {
    if (pinLoaded) { if (window.PinUtils && window.PinUtils.build) window.PinUtils.build(); return; }
    pinLoaded = true;
    var s = document.createElement("script");
    s.async = true; s.src = "https://assets.pinterest.com/js/pinit.js";
    document.body.appendChild(s);
  }

  // Live search: Wikimedia Commons' open API (no key, CORS-enabled, free licences).
  function commonsSearch(q, limit) {
    var url = "https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6" +
      "&gsrlimit=" + (limit || 30) + "&gsrsearch=" + encodeURIComponent(q + " filetype:bitmap") +
      "&prop=imageinfo&iiprop=url|size|extmetadata|mime&iiurlwidth=500";
    return fetch(url).then(function (r) { return r.json(); }).then(function (d) {
      var pages = d.query ? Object.keys(d.query.pages).map(function (k) { return d.query.pages[k]; }) : [];
      return pages.map(function (pg) {
        var ii = pg.imageinfo && pg.imageinfo[0]; if (!ii) return null;
        var m = ii.extmetadata || {}, w = ii.width, h = ii.height;
        if (!/jpe?g|png|webp/.test(ii.mime || "") || Math.max(w, h) < 900 || /logo|map|diagram|poster|plan|flag|signature/i.test(pg.title)) return null;
        var strip = function (s) { return (s || "").replace(/<[^>]+>/g, "").trim(); };
        return {
          id: "cm-" + pg.pageid, title: pg.title.replace(/^File:/, "").replace(/\.\w+$/, ""), page: ii.descriptionurl,
          thumb: ii.thumburl, full: ii.url, width: w, height: h,
          author: strip(m.Artist && m.Artist.value).slice(0, 80), license: strip(m.LicenseShortName && m.LicenseShortName.value),
          license_url: m.LicenseUrl && m.LicenseUrl.value, styles: [], palette: null,
          caption: pg.title.replace(/^File:/, "").replace(/\.\w+$/, "").replace(/[_\-]+/g, " ").slice(0, 70)
        };
      }).filter(Boolean);
    });
  }
  function paletteOf(p) {
    return new Promise(function (res) {
      var im = new Image(); im.crossOrigin = "anonymous";
      im.onload = function () { try { p.palette = E.readImage(im).palette; } catch (e) {} res(p); };
      im.onerror = function () { res(p); };
      im.src = p.thumb;
    });
  }
  function lbFind(id) {
    return LB.filter(function (p) { return p.id === id; })[0] || state.lb.live.filter(function (p) { return p.id === id; })[0] ||
      (state.lb.pool || []).filter(function (p) { return p.id === id; })[0];
  }
  function openLookbook(mode) {
    state.lb.live = []; state.lb.searching = false;
    state.lb.view = mode === "similar" && state.musePhoto ? { type: "similar" } : null;
    var dlg = $("#lookbook");
    if (!dlg.open) dlg.showModal();
    renderLookbook();
    if (state.lb.view) {
      var me = state.musePhoto;
      var q = ((me.pieces || []).slice(0, 2).join(" ") || (me.styles || ["street"])[0] + " street style") + " fashion";
      commonsSearch(q, 24).then(function (list) {
        return Promise.all(list.filter(function (p) { return p.id !== me.id; }).map(paletteOf));
      }).then(function (list) {
        list.forEach(function (p) { p.score = paletteSim(me.palette, p.palette); });
        state.lb.live = list.sort(function (a, b) { return b.score - a.score; }).slice(0, 18);
        if (state.lb.view && state.lb.view.type === "similar") renderLookbook();
      }).catch(function () {});
    }
  }
  function initLookbook() {
    $("#lbTabs").innerHTML = LB_TABS.map(function (t) {
      return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === state.lb.tab) + '">' + t[1] + "</button>";
    }).join("");
    var dlg = $("#lookbook");
    closeOnBackdrop(dlg);
    $("#lbTabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-tab]"); if (!b) return;
      state.lb.tab = b.dataset.tab; state.lb.view = null; $("#lbQuery").value = "";
      renderLookbook();
    });
    $("#lbSearch").addEventListener("submit", function (e) {
      e.preventDefault();
      var q = $("#lbQuery").value.trim(); if (!q) return;
      state.lb.live = []; state.lb.searching = false;
      state.lb.view = { type: "search", q: q };
      renderLookbook();
    });
    $("#lbView").addEventListener("click", function (e) {
      var t = e.target, cur = state.lb.current || {};
      if (t.closest("[data-back]")) { state.lb.view = null; renderLookbook(); return; }
      var x;
      if ((x = t.closest("[data-role]"))) { state.lb.role = x.dataset.role; renderLookbook(); return; }
      if ((x = t.closest("[data-lbstyle]"))) { state.lb.style = x.dataset.lbstyle; renderLookbook(); return; }
      if ((x = t.closest("[data-person]"))) { state.lb.view = { type: "person", id: x.dataset.person }; renderLookbook(); return; }
      if ((x = t.closest("[data-trend]"))) { state.lb.view = { type: "trend", id: x.dataset.trend }; renderLookbook(); return; }
      if ((x = t.closest("[data-live]"))) {
        var q = x.dataset.live;
        state.lb.searching = true; renderLookbook();
        commonsSearch(q + " fashion", 30).then(function (list) {
          state.lb.searching = false; state.lb.live = list;
          if (!list.length) list = [];
          renderLookbook();
          if (!list.length) $$(".lb-note", $("#lbView")).slice(-1).forEach(function (n) { n.textContent = "No freely licensed photos of “" + q + "” found."; });
        }).catch(function () { state.lb.searching = false; renderLookbook(); });
        return;
      }
      if (t.closest("[data-build]")) {
        lookToBuilder(cur.look || []); dlg.close(); scrollToId("atelier");
        toast("The look is in your Atelier. Swap any piece you like"); return;
      }
      if (t.closest("[data-muse-person]") && cur.person) {
        var p = cur.person, ph = (p.photos || [])[0];
        museFrom(ph && ph.img, p.palette, p.styles, p.signature_pieces, ph ? p.name + " · " + credit(ph) : "", p.id);
        dlg.close(); scrollToId("muse"); toast(p.name + " is your muse. Tap “Conjure looks”"); return;
      }
      if (t.closest("[data-muse-trend]") && cur.trend) {
        var tr = cur.trend;
        museFrom(null, tr.palette, tr.styles, tr.pieces, "", tr.id);
        $("#museText").value = tr.name + ": " + (tr.pieces || []).join(", ");
        dlg.close(); scrollToId("muse"); toast("“" + tr.name + "” is your muse. Tap “Conjure looks”"); return;
      }
      var piece = t.closest("[data-piece]");
      if (piece) { dlg.close(); openPiece(piece.dataset.piece); return; }
      var card = t.closest("[data-lb]");
      if (card) {
        var ph2 = lbFind(card.dataset.lb); if (!ph2) return;
        setMuseImage(ph2.img || ph2.thumb.replace(/\/\d+px-/, "/960px-"), credit(ph2), ph2);
        dlg.close(); toast("Muse chosen. Tap “Conjure looks” to see outfits in this spirit");
      }
    });
    $("#lbView").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.matches("[data-person],[data-trend],[data-lb]")) e.target.click();
    });
  }

  // ---------- the edit (swipe deck) ----------
  function fillDeck() {
    var seen = Object.assign({}, store.seen);
    state.deck.forEach(function (l) { seen[l.key] = 1; });
    var fresh = E.generate({ jams: jams(), taste: store.taste, seen: seen, muse: state.muse, count: 5 - state.deck.length });
    state.deck = state.deck.concat(fresh);
  }
  function lookCard(look, cls) {
    var n = look.items.length;
    return '<article class="look-card ' + cls + '" data-key="' + look.key + '">' +
      '<span class="stamp keep">Keep</span><span class="stamp pass">Pass</span>' +
      '<div class="look-head"><div><h3>' + esc(look.name) + '</h3><p class="by">' + n + " pieces · " +
        esc(uniqueBrands(look.items).join(", ")) + '</p></div><span class="pill">' + look.verdict + " · " + look.stats.cohesion + "%</span></div>" +
      '<div class="collage n' + n + '">' + look.items.map(function (it) { return tile(it, { caption: true, badge: true }); }).join("") + "</div>" +
      lookStats(look) +
      (look.reasons.length ? '<ul class="look-reasons">' + look.reasons.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul>" : "") +
      "</article>";
  }
  function renderDeck() {
    var deck = $("#deck");
    if (!state.deck.length) {
      deck.innerHTML = '<div class="deck-empty"><div><h3>The Edit is resting</h3><p>You have seen every look that fits your jams. Loosen your preferences, or start a fresh round.</p>' +
        '<button class="btn btn-sky" id="refreshEdit" type="button">Start a fresh round</button></div></div>';
      $("#refreshEdit").addEventListener("click", function () { store.seen = {}; save(); fillDeck(); renderDeck(); });
      return;
    }
    var shown = state.deck.slice(0, 3);
    deck.innerHTML = shown.map(function (l, i) { return lookCard(l, i === 0 ? "top-card" : i === 1 ? "behind" : "behind-2"); }).reverse().join("");
    bindDrag($(".top-card", deck));
  }
  function bindDrag(card) {
    if (!card) return;
    var startX = 0, startY = 0, dx = 0, dy = 0, active = false, moved = false;
    var keep = $(".stamp.keep", card), pass = $(".stamp.pass", card);
    card.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target.closest("[data-info]") || e.target.closest("[data-greener]")) return;
      active = true; moved = false; startX = e.clientX; startY = e.clientY; dx = dy = 0;
      card.setPointerCapture(e.pointerId); card.classList.add("dragging");
    });
    card.addEventListener("pointermove", function (e) {
      if (!active) return;
      dx = e.clientX - startX; dy = e.clientY - startY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) moved = true;
      card.style.transform = "translate(" + dx + "px," + dy * 0.25 + "px) rotate(" + dx / 16 + "deg)";
      keep.style.opacity = Math.max(0, Math.min(1, dx / 110));
      pass.style.opacity = Math.max(0, Math.min(1, -dx / 110));
    });
    function end(e) {
      if (!active) return;
      active = false; card.classList.remove("dragging");
      if (Math.abs(dx) > 110) { fly(dx > 0); return; }
      card.style.transform = ""; keep.style.opacity = pass.style.opacity = 0;
      if (!moved && e.type === "pointerup") {
        var t = document.elementFromPoint(e.clientX, e.clientY);
        var p = t && t.closest("[data-piece]");
        if (p) openPiece(p.dataset.piece);
      }
    }
    card.addEventListener("pointerup", end);
    card.addEventListener("pointercancel", end);
  }
  var flying = false;
  function fly(liked) {
    var card = $("#deck .top-card");
    if (!card || flying) return;
    flying = true;
    $(liked ? ".stamp.keep" : ".stamp.pass", card).style.opacity = 1;
    card.style.transform = "translate(" + (liked ? 140 : -140) + "%, -20px) rotate(" + (liked ? 24 : -24) + "deg)";
    card.style.opacity = 0;
    setTimeout(function () { flying = false; decide(liked); }, 320);
  }
  function decide(liked) {
    var look = state.deck.shift();
    if (!look) return;
    var predicted = E.tasteScore(store.taste, look.items, store.jams);
    if (store.kept + store.passed >= 3 && (predicted >= 0.5) === liked) store.hits++;
    store.seen[look.key] = 1;
    E.learn(store.taste, look.items, liked);
    if (liked) { store.kept++; if (addToWardrobe(look, "edit")) toast("“" + look.name + "” is now in your wardrobe"); }
    else store.passed++;
    save();
    if (state.deck.length < 3) fillDeck();
    renderDeck(); renderTaste();
  }
  function renderTaste() {
    var h = E.tasteHighlights(store.taste);
    var chip = function (cls) { return function (t) { return '<span class="chip tag ' + cls + '">' + esc(t.label) + "</span>"; }; };
    $("#tasteLoves").innerHTML = h.loves.length ? h.loves.map(chip("love")).join("") : '<span class="muted small">—</span>';
    $("#tasteAvoids").innerHTML = h.avoids.length ? h.avoids.map(chip("avoid")).join("") : '<span class="muted small">—</span>';
    var n = store.kept + store.passed;
    $("#tasteIntro").textContent = n ? "After " + n + " swipe" + (n === 1 ? "" : "s") + ", looksy is ranking new looks by what you respond to." : "Start swiping. Your taste profile will bloom here.";
    $("#keptCount").textContent = store.kept;
    $("#passedCount").textContent = store.passed;
    $("#accuracy").textContent = n > 3 ? Math.round((store.hits / (n - 3)) * 100) + "%" : "—";
  }
  function initEdit() {
    $("#keepBtn").addEventListener("click", function () { fly(true); });
    $("#passBtn").addEventListener("click", function () { fly(false); });
    $("#buyBtn").addEventListener("click", function () { if (state.deck[0]) shopFor(state.deck[0]); });
    document.addEventListener("keydown", function (e) {
      if (document.querySelector("dialog[open]") || /input|textarea|select/i.test(e.target.tagName)) return;
      var r = $("#deck").getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      if (e.key === "ArrowRight") fly(true);
      if (e.key === "ArrowLeft") fly(false);
    });
    $("#resetTaste").addEventListener("click", function () {
      store.taste = {}; store.seen = {}; store.kept = store.passed = store.hits = 0; save();
      state.deck = []; fillDeck(); renderDeck(); renderTaste(); toast("looksy has forgotten your taste: a clean slate");
    });
  }

  // ---------- atelier ----------
  var CATS = [["all", "All"], ["top", "Tops"], ["bottom", "Bottoms"], ["dress", "Dresses"], ["outer", "Outerwear"], ["shoes", "Shoes"], ["acc", "Accessories"]];
  var SLOT_LABEL = { outer: "Outerwear", top: "Top", bottom: "Bottom", dress: "Dress", shoes: "Shoes", acc: "Accessory" };
  var PAGE = 12;
  function builderItems() {
    return ["outer", "top", "dress", "bottom", "shoes", "acc"].map(function (c) { return E.byId[state.builder[c]]; }).filter(Boolean);
  }
  function matchScore(item, look) {
    var others = look.filter(function (o) { return E.compatibleCats(item, o); });
    if (!others.length) return null;
    return others.reduce(function (s, o) { return s + E.pair(item, o); }, 0) / others.length;
  }
  function renderCatalogue() {
    var q = $("#search").value.trim().toLowerCase();
    var sort = $("#sort").value;
    var look = builderItems();
    var all = D.items.filter(function (i) { return state.cat === "all" || i.cat === state.cat; });
    var visible = all.filter(function (i) { return E.allowed(i, jams()); });
    if (q) visible = visible.filter(function (i) { return (i.name + " " + i.brand + " " + i.color + " " + i.styles.join(" ") + " " + i.material).toLowerCase().indexOf(q) > -1; });
    visible.sort(function (a, b) {
      if (sort === "eco") return b.eco - a.eco;
      if (sort === "price") return a.price - b.price;
      if (sort === "deals") return (b.regular ? 1 - b.listPrice / b.regular : 0) - (a.regular ? 1 - a.listPrice / a.regular : 0);
      if (sort === "match" && look.length) return (matchScore(b, look) || 0) - (matchScore(a, look) || 0);
      return E.versatility(b).pct - E.versatility(a).pct;
    });
    var hidden = all.length - all.filter(function (i) { return E.allowed(i, jams()); }).length;
    $("#catalogueNote").textContent = visible.length + " piece" + (visible.length === 1 ? "" : "s") + (hidden ? " · " + hidden + " hidden by My jams" : "") +
      " · prices checked " + fmtDate(D.pricesChecked || D.updated);
    var rest = visible.length - state.shown;
    if (rest > 0) visible = visible.slice(0, state.shown);
    $("#catalogue").innerHTML = (visible.length ? visible.map(function (it) {
      var v = E.versatility(it), inLook = state.builder[it.cat] === it.id;
      var m = look.length && !inLook ? matchScore(it, look) : null;
      return '<article class="item' + (inLook ? " in-look" : "") + '">' + tile(it, { site: true }) +
        '<div><span class="brand">' + esc(it.brand) + "</span><h4>" + esc(it.name) + "</h4></div>" +
        '<div class="price-row">' + price(it) + "</div>" + availability(it) +
        '<div class="row">' + marks(it.eco, v.pct, "item:" + it.id) +
          (m != null ? '<span class="match-badge">' + Math.round(m * 100) + "% match</span>" : '<a class="shop" href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(domain(it.url)) + " ↗</a>") + "</div>" +
        '<button class="add" type="button" data-add="' + it.id + '">' + (inLook ? "✓ In your look" : "+ Add to look") + "</button>" +
        "</article>";
    }).join("") : '<div class="empty"><h3>Nothing here yet</h3><p>Try another search, or loosen your jams.</p></div>') +
      (rest > 0 ? '<button class="btn btn-ghost show-all" type="button" data-more>Show ' + Math.min(rest, 24) + " more · " + rest + " left</button>" : "");
  }
  function renderNearToggle() {
    var box = $("#nearOnly"), label = $("#nearLabel");
    box.checked = Boolean(store.jams.nearOnly);
    box.disabled = !state.near;
    var n = state.near ? Object.keys(state.near).filter(function (b) { return D.brands.some(function (x) { return x.name === b; }); }).length : 0;
    label.textContent = state.near ? "Only what I can buy near me (" + n + " of " + D.brands.length + " brands have a store close by)"
      : state.loading ? "Only what I can buy near me (finding stores…)" : "Only what I can buy near me (needs the store search, see Stores)";
  }
  function toggleInLook(id) {
    var it = E.byId[id];
    if (state.builder[it.cat] === id) { delete state.builder[it.cat]; }
    else {
      if (it.cat === "dress") { delete state.builder.top; delete state.builder.bottom; }
      if (it.cat === "top" || it.cat === "bottom") delete state.builder.dress;
      // Keep the look wearable by one person: drop pieces cut for a different wearer.
      Object.keys(state.builder).forEach(function (c) {
        var o = E.byId[state.builder[c]];
        if (o && o.gender && it.gender && o.gender !== it.gender && o.gender !== "unisex" && it.gender !== "unisex") delete state.builder[c];
      });
      state.builder[it.cat] = id;
    }
    renderBuilder(); renderCatalogue();
  }
  function renderBuilder() {
    var items = builderItems();
    var cats = state.builder.dress ? ["outer", "dress", "shoes", "acc"] : ["outer", "top", "bottom", "shoes", "acc"];
    $("#slots").innerHTML = cats.map(function (c) {
      var it = E.byId[state.builder[c]];
      if (!it) return '<div class="slot"><div class="thumb"></div><div class="meta"><b>' + SLOT_LABEL[c] + "</b>Pick from the catalogue</div><span></span></div>";
      return '<div class="slot filled"><div class="thumb" data-piece="' + it.id + '">' + img(it) + '</div><div class="meta"><b>' + esc(it.name) + "</b>" +
        esc(it.brand) + " · " + price(it, { change: false }) + '</div><button class="x" type="button" data-add="' + it.id + '" aria-label="Remove ' + esc(it.name) + '">×</button></div>';
    }).join("");
    var ready = items.length >= 2;
    $("#saveLook").disabled = $("#buyLook").disabled = !ready;
    if (!items.length) {
      $("#builderName").textContent = "Your look"; $("#builderVerdict").textContent = "Empty canvas";
      $("#builderMeters").innerHTML = ""; $("#builderAdvice").textContent = "Add a few pieces and looksy will tell you how they get along.";
      return;
    }
    var look = E.decorate(items), s = look.stats;
    $("#builderName").textContent = ready ? look.name : "Your look";
    $("#builderVerdict").textContent = ready ? look.verdict + " · " + s.cohesion + "%" : "Just begun";
    var over = store.jams.budget && s.price > store.jams.budget;
    state.looks[look.key] = look;
    $("#builderMeters").innerHTML = stat("Total" + (over ? " · over budget" : ""), total(s)) + stat("Cohesion", ready ? s.cohesion + "%" : "—") +
      '<div class="stat marks-stat wide">' + marks(s.eco, s.vers, "look:" + look.key) + "</div>" + (ready ? greenerBtn(look) : "");
    $("#builderAdvice").textContent = advise(items);
  }
  function advise(items) {
    if (items.length < 2) { var v = E.versatility(items[0]); return items[0].name + " pairs with " + v.pct + "% of the pieces it can be worn with. " + v.verdict; }
    var worst = null;
    for (var i = 0; i < items.length; i++) for (var j = i + 1; j < items.length; j++) {
      var p = E.pair(items[i], items[j]);
      if (!worst || p < worst.p) worst = { p: p, a: items[i], b: items[j] };
    }
    var tip = "";
    if (!items.some(function (i) { return i.cat === "shoes"; })) {
      var best = D.items.filter(function (i) { return i.cat === "shoes" && E.allowed(i, jams()) && matchScore(i, items) != null; })
        .sort(function (a, b) { return matchScore(b, items) - matchScore(a, items); })[0];
      if (best) tip = " To finish it, looksy suggests the " + best.brand + " " + best.name + ".";
    }
    if (worst.p < 0.62) return "The " + worst.a.name + " and the " + worst.b.name + " argue a little. A neutral bridge would soothe them." + tip;
    var r = E.reasons(items);
    return (r.length ? r[0] + ". " : "") + "Everything here gets along beautifully." + tip;
  }
  function initAtelier() {
    $("#catTabs").innerHTML = CATS.map(function (c) {
      return '<button class="tab" role="tab" type="button" data-cat="' + c[0] + '" aria-selected="' + (c[0] === state.cat) + '">' + c[1] + "</button>";
    }).join("");
    $("#catTabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-cat]"); if (!b) return;
      state.cat = b.dataset.cat; state.shown = PAGE;
      $$("#catTabs .tab").forEach(function (t) { t.setAttribute("aria-selected", String(t === b)); });
      renderCatalogue();
    });
    $("#search").addEventListener("input", function () { state.shown = PAGE; renderCatalogue(); });
    $("#nearOnly").addEventListener("change", function (e) {
      store.jams.nearOnly = e.target.checked; store.jamsAt = Date.now(); save();
      state.shown = PAGE; renderCatalogue();
      state.deck = []; fillDeck(); renderDeck();
      toast(e.target.checked ? "Showing only pieces from brands with a store near you" : "Showing the whole catalogue");
    });
    renderNearToggle();
    $("#sort").addEventListener("change", renderCatalogue);
    $("#atelier").addEventListener("click", function (e) {
      if (e.target.closest("a") || e.target.closest("[data-info]")) return;
      if (e.target.closest("[data-more]")) { state.shown += 24; renderCatalogue(); return; }
      var add = e.target.closest("[data-add]");
      if (add) { toggleInLook(add.dataset.add); return; }
      var p = e.target.closest("[data-piece]");
      if (p) openPiece(p.dataset.piece);
    });
    $("#saveLook").addEventListener("click", function () {
      var look = E.decorate(builderItems());
      toast(addToWardrobe(look, "atelier") ? "“" + look.name + "” saved to your wardrobe" : "This look is already in your wardrobe");
    });
    $("#buyLook").addEventListener("click", function () { shopFor(E.decorate(builderItems())); });
    $("#clearLook").addEventListener("click", function () { state.builder = {}; renderBuilder(); renderCatalogue(); });
  }

  // ---------- wardrobe ----------
  function renderWardrobe() {
    $("#wardrobeCount").textContent = store.wardrobe.length;
    var list = $("#wardrobeList");
    if (!store.wardrobe.length) {
      list.innerHTML = '<div class="empty"><h3>An empty closet, full of promise</h3><p>Keep looks in the Edit or compose your own in the Atelier.</p><p><a class="btn btn-sky" href="#edit">Start swiping</a></p></div>';
      return;
    }
    list.innerHTML = store.wardrobe.map(function (w) {
      var look = E.fromIds(w.ids);
      var drops = look.items.filter(function (i) { return i.change && i.change.to < i.change.from; }).length;
      return '<article class="saved" data-key="' + w.key + '">' +
        '<div class="look-head"><div><h3>' + esc(look.name) + '</h3><p class="by muted small">' + (w.source === "atelier" ? "Composed in the Atelier" : "Kept from the Edit") +
          (drops ? ' · <span class="delta down">' + drops + " price drop" + (drops > 1 ? "s" : "") + "</span>" : "") + '</p></div><span class="pill">' + look.stats.cohesion + "%</span></div>" +
        '<div class="strip">' + look.items.map(function (it) { return tile(it); }).join("") + "</div>" +
        lookStats(look) +
        '<div class="actions"><button class="btn btn-sky" data-act="buy" type="button">Find it nearby</button><button class="btn btn-ghost" data-act="edit" type="button">Refine</button><button class="btn btn-link" data-act="remove" type="button">Remove</button></div>' +
        "</article>";
    }).join("");
  }
  function initWardrobe() {
    $("#wardrobeList").addEventListener("click", function (e) {
      if (e.target.closest("[data-info]")) return;
      var p = e.target.closest("[data-piece]");
      if (p) { openPiece(p.dataset.piece); return; }
      var b = e.target.closest("[data-act]"); if (!b) return;
      var key = b.closest("[data-key]").dataset.key;
      var w = store.wardrobe.filter(function (x) { return x.key === key; })[0];
      if (b.dataset.act === "buy") shopFor(E.fromIds(w.ids));
      if (b.dataset.act === "edit") {
        state.builder = {};
        w.ids.forEach(function (id) { state.builder[E.byId[id].cat] = id; });
        renderBuilder(); renderCatalogue(); scrollToId("atelier");
      }
      if (b.dataset.act === "remove") {
        store.wardrobe = store.wardrobe.filter(function (x) { return x.key !== key; });
        if (state.shoppingFor && state.shoppingFor.key === key) state.shoppingFor = null;
        save(); renderWardrobe(); renderShoppingFor(); renderStores();
      }
    });
  }

  // ---------- stores ----------
  var MALL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6"/></svg>';
  function mapsEmbed(lat, lng) { return "https://maps.google.com/maps?q=" + lat + "," + lng + "&z=16&output=embed"; }
  function mapsDirections(o, s) { return "https://www.google.com/maps/dir/?api=1&origin=" + o.lat + "," + o.lng + "&destination=" + s.lat + "," + s.lng + "&travelmode=walking"; }
  function mapsPlace(s) { return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(s.name + " " + (s.mall || s.street || "")) + "%20" + s.lat + "," + s.lng; }
  function travel(km) {
    var walk = Math.round((km / 4.8) * 60);
    if (walk <= 40) return walk + " min walk";
    return Math.max(5, Math.round((km / 25) * 60 + 4)) + " min by car";
  }
  function dist(km) { return km < 1 ? Math.round(km * 1000) + " m" : km.toFixed(1) + " km"; }
  function inCatalogue(brand) { return D.brands.some(function (b) { return b.name === brand; }); }

  function shopFor(look) {
    state.shoppingFor = look;
    renderShoppingFor(); renderStores();
    var first = state.stores.filter(function (s) { return carries(s, look).length; })[0];
    if (first) selectStore(first.id);
    scrollToId("boutiques");
  }
  function carries(st, look) { return look.items.filter(function (i) { return i.brand === st.brand; }); }
  function renderShoppingFor() {
    var box = $("#shoppingFor");
    var looks = store.wardrobe.map(function (w) { return E.fromIds(w.ids); });
    var current = state.shoppingFor;
    if (current && !looks.some(function (l) { return l.key === current.key; })) looks.unshift(current);
    if (!looks.length) { box.innerHTML = ""; return; }
    box.innerHTML = '<span class="label">Shopping for</span><div class="chips">' +
      '<button class="chip" type="button" data-shop="" aria-pressed="' + !current + '">All stores</button>' +
      looks.map(function (l) { return '<button class="chip" type="button" data-shop="' + l.key + '" aria-pressed="' + Boolean(current && current.key === l.key) + '">' + esc(l.name) + "</button>"; }).join("") +
      "</div>";
    box.onclick = function (e) {
      var b = e.target.closest("[data-shop]"); if (!b) return;
      state.shoppingFor = b.dataset.shop ? looks.filter(function (l) { return l.key === b.dataset.shop; })[0] : null;
      renderShoppingFor(); renderStores();
    };
  }
  function storeRow(s) {
    var look = state.shoppingFor, got = look ? carries(s, look) : [];
    var mall = s.mall ? '<span class="mall">' + MALL_ICON + esc(s.mall) + "</span>" : "";
    var cat = inCatalogue(s.brand) ? "" : '<span class="in-cat no">Stores only</span>';
    var line = look
      ? "Brand store for <b>" + got.length + " of " + look.items.length + "</b> pieces: " + esc(got.map(function (i) { return i.name; }).join(", ")) + ". Check stock before you go."
      : esc([s.street, s.city].filter(Boolean).join(", ")) + (s.hours ? '<span class="hours">' + esc(s.hours) + "</span>" : "");
    return '<li class="store' + (state.activeStore === s.id ? " active" : "") + '" data-store="' + s.id + '" tabindex="0">' +
      '<div class="row"><div><span class="brand-tag">' + esc(s.brand) + "</span>" + cat + "<h4>" + esc(s.name) + "</h4>" + mall + "</div>" +
      '<div class="dist">' + dist(s.km) + "<small>" + travel(s.km) + "</small></div></div>" +
      (line ? '<p class="carries">' + line + "</p>" : "") +
      '<div class="links"><a class="btn btn-sky" target="_blank" rel="noopener" href="' + mapsDirections(state.origin, s) + '">Directions ↗</a>' +
      '<a class="btn btn-ghost" target="_blank" rel="noopener" href="' + mapsPlace(s) + '">Reviews on Google Maps ↗</a></div></li>';
  }
  function renderStores() {
    var o = state.origin, look = state.shoppingFor, list = $("#stores");
    if (!o) return;
    var stores = state.stores.slice();
    if (look) {
      var brands = uniqueBrands(look.items);
      stores = stores.filter(function (s) { return brands.indexOf(s.brand) > -1; });
    }
    if (state.brandFilter) stores = stores.filter(function (s) { return s.brand === state.brandFilter; });
    if (!stores.length) {
      list.innerHTML = '<li class="stores-empty">' + (state.loading ? "Finding stores near you…" :
        look ? "None of this look's brands has a store within 12 km. Shop the pieces online from the catalogue links." :
        "No stores of these brands within 12 km. Try a nearby city centre.") + "</li>";
      return;
    }
    var shown = stores.slice(0, state.storesShown);
    list.innerHTML = shown.map(storeRow).join("") + (stores.length > shown.length
      ? '<li class="more-row"><button class="btn btn-ghost" type="button" data-more-stores>Show ' + Math.min(stores.length - shown.length, 12) + " more · " + (stores.length - shown.length) + " left</button></li>" : "");
    if (!state.activeStore || !stores.some(function (s) { return s.id === state.activeStore; })) selectStore(stores[0].id);
  }
  function renderBrandFilter() {
    var counts = {};
    state.stores.forEach(function (s) { counts[s.brand] = (counts[s.brand] || 0) + 1; });
    var brands = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    $("#brandFilter").innerHTML = brands.length > 1 ? '<button class="chip" type="button" data-brand="" aria-pressed="' + !state.brandFilter + '">All</button>' +
      brands.map(function (b) { return '<button class="chip" type="button" data-brand="' + esc(b) + '" aria-pressed="' + (state.brandFilter === b) + '">' + esc(b) + " · " + counts[b] + "</button>"; }).join("") : "";
  }
  function selectStore(id) {
    var s = state.stores.filter(function (x) { return x.id === id; })[0]; if (!s) return;
    state.activeStore = id;
    $("#map").src = mapsEmbed(s.lat, s.lng);
    $("#map").title = "Map of " + s.name + (s.mall ? " in " + s.mall : "");
    $$("#stores .store").forEach(function (li) { li.classList.toggle("active", li.dataset.store === id); });
  }

  // ---------- recommendations: where it's worth going ----------
  // Stores are grouped by mall (one trip, many brands). Each place is scored on how many of the visitor's
  // catalogue brands it has, how many looksy pieces those brands carry, how many brands overall, and distance.
  var pieceCache = {};
  function pieceCount(brand) {
    var k = brand + "|" + JSON.stringify(store.jams);
    if (pieceCache[k] == null) pieceCache[k] = D.items.filter(function (i) { return i.brand === brand && E.allowed(i, store.jams); }).length;
    return pieceCache[k];
  }
  function placesFrom(stores) {
    var groups = {};
    stores.forEach(function (s) {
      // "Alfa Akropole" and "AKROPOLE ALFA" are the same centre: compare names word by word.
      var k = s.mall ? "mall:" + s.mall.toLowerCase().replace(/[^a-zа-яā-ž0-9 ]/gi, " ").split(/\s+/).filter(Boolean).sort().join(" ") : "store:" + s.id;
      var g = groups[k] || (groups[k] = { name: s.mall || s.name, mall: Boolean(s.mall), stores: [], brands: [], km: s.km, lat: s.lat, lng: s.lng, first: s });
      g.stores.push(s);
      if (g.brands.indexOf(s.brand) === -1) g.brands.push(s.brand);
      if (s.km < g.km) { g.km = s.km; g.lat = s.lat; g.lng = s.lng; g.first = s; }
    });
    return Object.keys(groups).map(function (k) {
      var g = groups[k];
      g.ours = g.brands.filter(inCatalogue);
      g.pieces = g.ours.reduce(function (n, b) { return n + pieceCount(b); }, 0);
      g.score = (g.ours.length * 20 + g.pieces * 0.4 + g.brands.length * 6) / (1 + g.km / 2.5);
      return g;
    });
  }
  function pickCard(label, why, g) {
    var brands = g.brands.slice().sort(function (a, b) { return inCatalogue(b) - inCatalogue(a); });
    return '<article class="pick">' +
      '<span class="pick-label">' + label + "</span>" +
      "<h4>" + esc(g.name) + "</h4>" +
      '<p class="pick-meta">' + (g.mall ? "Mall · " : "") + dist(g.km) + " · " + travel(g.km) + "</p>" +
      '<p class="pick-why">' + why + "</p>" +
      '<div class="chips small">' + brands.slice(0, 8).map(function (b) { return '<span class="chip tag' + (inCatalogue(b) ? " love" : "") + '">' + esc(b) + "</span>"; }).join("") +
        (brands.length > 8 ? '<span class="chip tag">+' + (brands.length - 8) + "</span>" : "") + "</div>" +
      '<p class="pick-count"><b>' + g.ours.length + "</b> of your brands · <b>" + g.pieces + "</b> looksy pieces</p>" +
      '<div class="links"><a class="btn btn-sky" target="_blank" rel="noopener" href="' + mapsDirections(state.origin, g) + '">Directions ↗</a>' +
      '<a class="btn btn-ghost" target="_blank" rel="noopener" href="' + mapsPlace({ name: g.name, lat: g.lat, lng: g.lng }) + '">Reviews ↗</a>' +
      '<button class="btn btn-link" type="button" data-show-store="' + g.first.id + '">Show on map</button></div></article>';
  }
  function renderPicks() {
    var box = $("#storePicks");
    var gs = placesFrom(state.stores).filter(function (g) { return g.ours.length; });
    if (!gs.length) { box.innerHTML = ""; return; }
    var used = [], take = function (list) { var g = list.filter(function (x) { return used.indexOf(x) === -1; })[0]; if (g) used.push(g); return g; };
    var pick = take(gs.slice().sort(function (a, b) { return b.score - a.score; }));
    var most = take(gs.slice().sort(function (a, b) { return b.pieces - a.pieces || b.brands.length - a.brands.length; }));
    var close = take(gs.slice().sort(function (a, b) { return a.km - b.km; }));
    box.innerHTML = [
      pick && pickCard("Our pick", "The best mix of choice and distance" + (pick.mall ? ": several of your brands under one roof." : "."), pick),
      most && pickCard("Most options", "The widest choice of looksy pieces in one place.", most),
      close && pickCard("Closest", "The shortest trip to one of your brands.", close)
    ].filter(Boolean).join("");
  }
  function renderIndies(shops, failed) {
    var box = $("#indies"), o = state.origin;
    var gmaps = "https://www.google.com/maps/search/clothing+boutique/@" + o.lat + "," + o.lng + ",14z";
    if (failed || !shops.length) {
      box.innerHTML = '<p class="muted small">Looking for independent boutiques? <a href="' + gmaps + '" target="_blank" rel="noopener">Browse them on Google Maps ↗</a></p>';
      return;
    }
    box.innerHTML = "<h3>Independent boutiques</h3><ul class=\"indie-list\">" +
      shops.slice(0, 6).map(function (s) {
        return "<li><div><b>" + esc(s.name) + "</b><span>" + dist(s.km) + (s.street ? " · " + esc(s.street) : "") + "</span></div>" +
          '<a href="' + mapsDirections(o, s) + '" target="_blank" rel="noopener">Directions ↗</a></li>';
      }).join("") + "</ul>";
  }
  function retryLink() { return '<button class="btn btn-link small" type="button" data-retry>Try again</button>'; }
  function showStep(where) {
    $("#whereStep").hidden = !where;
    $("#storeResults").hidden = where;
  }
  function setOrigin(o, label) {
    state.origin = o; state.activeStore = null; state.stores = []; state.loading = true; state.near = null;
    state.brandFilter = null; state.storesShown = 8;
    if (o.real) { store.origin = o; save(); }
    var place = (label || o.label || "you").split(",")[0];
    showStep(false);
    $("#geoStatus").innerHTML = "Finding stores near <b>" + esc(place) + "</b>…";
    $("#storePicks").innerHTML = '<div class="pick skeleton"></div><div class="pick skeleton"></div><div class="pick skeleton"></div>';
    renderStores();
    $("#indies").innerHTML = "";
    var onMore = function (more) {
      if (state.origin !== o) return; // the visitor has moved on
      var have = {};
      state.stores.forEach(function (s) { have[s.brand + "|" + s.lat.toFixed(3) + "," + s.lng.toFixed(3)] = 1; });
      more.forEach(function (s) { if (!have[s.brand + "|" + s.lat.toFixed(3) + "," + s.lng.toFixed(3)]) state.stores.push(s); });
      state.stores.sort(function (a, b) { return a.km - b.km; });
      if (state.near) more.forEach(function (s) { if (state.near[s.brand] == null || s.km < state.near[s.brand]) state.near[s.brand] = s.km; });
      if (state.covered && !more.partial) state.covered = null; // the live search answered for the rest too
      renderPicks(); renderBrandFilter(); renderStores(); renderCatalogue(); renderNearToggle();
    };
    P.findStores(o, D.storeBrands, { radius: 12, onMore: onMore }).then(function (stores) {
      state.stores = stores; state.loading = false;
      state.covered = stores.covered ? stores.covered.slice() : null;
      // Only claim "online only" when the store search really answered; an empty or partial reply means "unknown".
      state.near = stores.length && !stores.partial ? {} : null;
      if (state.near) stores.forEach(function (s) { if (state.near[s.brand] == null || s.km < state.near[s.brand]) state.near[s.brand] = s.km; });
      renderCatalogue(); renderNearToggle();
      if (store.jams.nearOnly) { state.deck = []; fillDeck(); renderDeck(); }
      var malls = stores.filter(function (s) { return s.mall; }).map(function (s) { return s.mall; }).filter(function (m, i, a) { return a.indexOf(m) === i; });
      $("#geoStatus").innerHTML = "<b>" + stores.length + "</b> stores of your brands within 12 km of <b>" + esc(place) + "</b>" +
        (malls.length ? ", in <b>" + malls.length + "</b> mall" + (malls.length === 1 ? "" : "s") : "") + "." +
        (stores.partial ? " Some brands didn't load. " + retryLink() : "");
      setStoreFact(stores.length, place);
      renderPicks(); renderBrandFilter(); renderStores();
    }).catch(function () {
      state.loading = false;
      $("#storePicks").innerHTML = "";
      $("#geoStatus").innerHTML = "The store map didn't answer just now. " + retryLink();
      renderStores(); renderCatalogue(); renderNearToggle();
    });
    P.findIndependents(o).then(function (shops) { renderIndies(shops, false); }, function () { renderIndies([], true); });
  }
  function locate() {
    var btn = $("#locate");
    if (!navigator.geolocation) { toast("Your browser can't share a location. Type a city instead"); return; }
    btn.disabled = true; btn.lastChild.textContent = " Finding you…";
    var done = function () { btn.disabled = false; btn.lastChild.textContent = " Use my location"; };
    navigator.geolocation.getCurrentPosition(function (pos) {
      done();
      var o = { lat: +pos.coords.latitude.toFixed(5), lng: +pos.coords.longitude.toFixed(5), real: true, label: "your location" };
      setOrigin(o, o.label);
      // Name the place quietly once we know it; the stores don't wait for it.
      P.reverse(o).then(function (l) {
        if (!l || state.origin !== o) return;
        o.label = l; store.origin = o; save();
        $("#geoStatus").innerHTML = $("#geoStatus").innerHTML.replace("your location", esc(l.split(",")[0]));
      }, function () {});
    }, function () {
      done();
      toast("Location wasn't shared. Type your city instead");
      $("#address").focus();
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  }
  function initStores() {
    $("#geoStatus").addEventListener("click", function (e) {
      if (e.target.closest("[data-retry]") && state.origin) setOrigin(state.origin, state.origin.label);
    });
    $("#changePlace").addEventListener("click", function () {
      showStep(true); $("#address").focus();
    });
    $("#storePicks").addEventListener("click", function (e) {
      var b = e.target.closest("[data-show-store]"); if (!b) return;
      selectStore(b.dataset.showStore);
      $(".map-frame").scrollIntoView({ behavior: "smooth", block: "center" });
    });
    $("#brandFilter").addEventListener("click", function (e) {
      var b = e.target.closest("[data-brand]"); if (!b) return;
      state.brandFilter = b.dataset.brand || null; state.storesShown = 8;
      renderBrandFilter(); renderStores();
    });
    $("#stores").addEventListener("click", function (e) {
      if (e.target.closest("a")) return;
      if (e.target.closest("[data-more-stores]")) { state.storesShown += 12; renderStores(); return; }
      var li = e.target.closest("[data-store]"); if (li) selectStore(li.dataset.store);
    });
    $("#stores").addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.dataset && e.target.dataset.store) selectStore(e.target.dataset.store);
    });
    $("#locate").addEventListener("click", locate);
    var sugg = $("#suggestions"), results = [];
    $("#addressForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var q = $("#address").value.trim(); if (!q) return;
      sugg.hidden = false; sugg.innerHTML = '<li class="muted small" style="padding:10px 12px">Looking up “' + esc(q) + "”…</li>";
      P.geocode(q).then(function (r) {
        results = r;
        if (r.length === 1) { pickPlace(r[0]); return; }
        sugg.innerHTML = r.length ? r.map(function (x, i) { return '<li><button type="button" data-i="' + i + '">' + esc(x.label) + "</button></li>"; }).join("")
          : '<li class="muted small" style="padding:10px 12px">No match. Try adding the country.</li>';
      }).catch(function () { sugg.innerHTML = '<li class="muted small" style="padding:10px 12px">Place search is unavailable right now. Try “Use my location”.</li>'; });
    });
    function pickPlace(r) {
      sugg.hidden = true; $("#address").value = r.label;
      setOrigin({ lat: r.lat, lng: r.lng, label: r.label, real: true }, r.label);
    }
    sugg.addEventListener("click", function (e) {
      var b = e.target.closest("[data-i]"); if (b) pickPlace(results[+b.dataset.i]);
    });
    document.addEventListener("click", function (e) { if (!e.target.closest("#addressForm")) sugg.hidden = true; });

    // First ask where the visitor is; a place they chose before is remembered on this device.
    // A shared link can carry a place: ?near=56.95,24.11
    var shared = (location.search.match(/[?&]near=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) || []);
    if (shared[1]) setOrigin({ lat: +shared[1], lng: +shared[2], label: "the shared place" }, "the shared place");
    else if (state.origin) setOrigin(state.origin, state.origin.label);
    else showStep(true);
  }

  // ---------- sources ----------
  function renderSources() {
    $("#catalogueMeta").textContent = D.items.length + " pieces from " + D.brands.length + " official brand websites. Prices are re-checked against each product page every day (last check " + fmtDate(D.pricesChecked || D.updated) + "). Each piece links to its product page.";
    $("#sourceBrands").innerHTML = D.brands.map(function (b) {
      return "<li><div><b>" + esc(b.name) + '</b> <span>· ' + b.count + ' pieces</span></div><a href="' + esc(b.site) + '" target="_blank" rel="noopener">' + esc(domain(b.site)) + " ↗</a></li>";
    }).join("");
    $("#sourceChains").innerHTML = D.storeBrands.map(function (b) {
      return '<span class="chip tag' + (inCatalogue(b) ? "" : " stores-only") + '">' + esc(b) + (inCatalogue(b) ? "" : " · stores only") + "</span>";
    }).join("");
    $("#ecoLegend").innerHTML = [[72, "Greener choice: 60% and up"], [48, "Middle ground: 40–59%"], [25, "Higher impact: under 40%"]].map(function (x) {
      return "<div>" + eco(x[0]) + "<span>" + x[1] + "</span></div>";
    }).join("") + "<div>" + vers(75) + "<span>Versatility: share of pieces it pairs well with</span></div>";
  }

  // ---------- greener swaps ----------
  function priceDelta(from, to) {
    var d = to.price - from.price;
    return Math.abs(d) < 0.5 ? "same price" : (d < 0 ? eur(-d) + " cheaper" : eur(d) + " more");
  }
  function openGreener(key) {
    var look = state.looks[key] || E.fromIds(key.split("+"));
    var options = E.greenerLook(look.items, jams());
    state.greener = { look: look, options: options };
    var body = '<header class="sheet-head"><div><p class="eyebrow">A greener take on</p><h2>' + esc(look.name) + "</h2></div>" +
      '<button class="close" type="button" data-close aria-label="Close">×</button></header><div class="sheet-body">' +
      '<p class="muted">This look scores ' + eco(look.stats.eco) + " for sustainability. Each idea below swaps one piece for a lookalike made from lower-impact fibres, chosen to keep the colour, the style and the way the outfit works together.</p>";
    if (!options.length) {
      body += '<div class="empty"><h3>Already the greenest version</h3><p>We couldn\'t find a lookalike that\'s clearly more sustainable for any piece in this look. New pieces arrive daily, so check back soon.</p></div>';
    } else {
      body += '<ol class="swaps">' + options.map(function (o, i) {
        return '<li class="swap">' +
          '<div class="swap-pair">' + tile(o.from) + '<span class="swap-arrow" aria-hidden="true">→</span>' + tile(o.to) + "</div>" +
          '<div class="swap-text"><b>Swap the ' + esc(o.from.name) + "</b> for " + esc(o.to.brand) + "'s " + esc(o.to.name) + ".<br>" +
            '<span class="swap-meta">' + eco(o.from.eco) + " → " + eco(o.to.eco) + " on this piece · the look goes " + look.stats.eco + "% → <b>" + o.look.stats.eco + "%</b> · " + priceDelta(o.from, o.to) + "</span></div>" +
          '<div class="swap-actions"><button class="btn btn-sky" type="button" data-swap="' + i + '">Swap it in my look</button>' +
          '<button class="btn btn-ghost" type="button" data-keep-swap="' + i + '">Save the greener look</button></div></li>';
      }).join("") + "</ol>";
    }
    $("#greenerBody").innerHTML = body + '<p class="muted small">Scores are estimates from each piece\'s listed fibres. Tap ⓘ on any piece for the details.</p></div>';
    var dlg = $("#greener");
    if (!dlg.open) dlg.showModal();
  }
  function initGreener() {
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-greener]");
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      openGreener(b.dataset.greener);
    }, true);
    var dlg = $("#greener");
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg || e.target.closest("[data-close]")) { dlg.close(); return; }
      var s = e.target.closest("[data-swap]"), k = e.target.closest("[data-keep-swap]");
      if (s || k) {
        var o = state.greener.options[+(s || k).dataset[s ? "swap" : "keepSwap"]];
        if (s) {
          state.builder = {};
          o.look.items.forEach(function (it) { state.builder[it.cat] = it.id; });
          renderBuilder(); renderCatalogue(); dlg.close(); scrollToId("atelier");
          toast("Swapped in: " + o.to.name + ". Your look is now " + o.look.stats.eco + "% sustainable");
        } else {
          toast(addToWardrobe(o.look, "atelier") ? "“" + o.look.name + "” saved to your wardrobe" : "That look is already in your wardrobe");
        }
        return;
      }
      var p = e.target.closest("[data-piece]");
      if (p) { dlg.close(); openPiece(p.dataset.piece); }
    });
  }
  function greenerPieces(it) {
    var ctx = builderItems().filter(function (x) { return x.id !== it.id; });
    var list = E.greenerFor(it, ctx, jams());
    if (!list.length) return "";
    return '<div class="greener-alts"><span class="label">' + LEAF + "Greener lookalikes</span>" +
      '<div class="pairs">' + list.map(function (s) { return '<div class="alt">' + tile(s.item) + "<span>" + eco(s.item.eco) + ' <em>+' + s.gain + "</em></span></div>"; }).join("") + "</div></div>";
  }

  // ---------- score explainer ----------
  function brandStory(brand) {
    var b = (D.brandInfo || {})[brand];
    if (!b) return '<p class="muted small">We haven\'t researched how ' + esc(brand) + " sources its products yet.</p>";
    var facts = [["Made mainly in", b.made_in], ["Supplier list", b.supplier_list === true ? "Published" : b.supplier_list === false ? "Not published" : null],
      ["Programme", b.programme], ["Rating", b.rating], ["Worth knowing", b.caveat]].filter(function (f) { return f[1]; });
    return "<p>" + esc(b.summary) + "</p>" +
      (facts.length ? '<dl class="facts">' + facts.map(function (f) { return "<div><dt>" + f[0] + "</dt><dd>" + esc(f[1]) + "</dd></div>"; }).join("") + "</dl>" : "") +
      ((b.commitments || []).length ? '<ul class="commit">' + b.commitments.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul>" : "") +
      '<p class="sources-line">Sources: ' + (b.sources || []).map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + "</a>"; }).join(" · ") +
      (b.checked ? " · checked " + fmtDate(b.checked) : "") + "</p>";
  }
  function fibreTable(it) {
    if (!it.fibres || !it.fibres.length) return '<p class="muted small">The brand doesn\'t list this piece\'s fibres, so it gets a neutral 35%.</p>';
    return '<table class="fibres"><thead><tr><th>Fibre</th><th>Share</th><th>Fibre score</th></tr></thead><tbody>' +
      it.fibres.map(function (f) { return "<tr><td>" + esc(f[0]) + "</td><td>" + f[1] + "%</td><td>" + eco(f[2]) + "</td></tr>"; }).join("") +
      "</tbody></table>" + (it.labels.length ? '<p class="small">+8 points for the brand\'s eco label: ' + esc(it.labels.join(", ")) + ".</p>" : "");
  }
  function openInfo(spec) {
    var parts = spec.split(":"), kind = parts[0], id = parts.slice(1).join(":"), html;
    if (kind === "item") {
      var it = E.byId[id], v = E.versatility(it), lv = E.ecoLevel(it.eco);
      html = '<header class="sheet-head"><div><p class="eyebrow">' + esc(it.brand) + "</p><h2>" + esc(it.name) + '</h2></div><button class="close" type="button" data-close aria-label="Close">×</button></header>' +
        '<div class="sheet-body info-body">' +
        '<section><h3>' + eco(it.eco) + " Sustainability</h3><p><b>" + lv.label + ".</b> A weighted average of the fibres in the main fabric: recycled, organic and low-impact fibres score high, virgin synthetics low. It's an estimate from the listed composition, not a certification.</p>" + fibreTable(it) + "</section>" +
        "<section><h3>How " + esc(it.brand) + " sources its products</h3>" + brandStory(it.brand) + "</section>" +
        "<section><h3>" + vers(v.pct) + " Versatility</h3><p>It pairs well with <b>" + v.count + " of " + v.pool + "</b> pieces it can be worn with. Two pieces pair well when their colours harmonise (45%), they share a style (35%) and sit at a similar level of dressiness (20%). " + esc(v.verdict) + "</p>" +
          '<div class="pairs">' + v.best.map(function (b) { return tile(b); }).join("") + "</div></section></div>";
    } else {
      var look = state.looks[id] || E.fromIds(id.split("+"));
      html = '<header class="sheet-head"><div><p class="eyebrow">The scores of</p><h2>' + esc(look.name) + '</h2></div><button class="close" type="button" data-close aria-label="Close">×</button></header>' +
        '<div class="sheet-body info-body"><section><p>A look\'s <b>sustainability</b> ' + eco(look.stats.eco) + " is the average of its pieces, weighted by price, so the pieces you invest in count most. Its <b>versatility</b> " + vers(look.stats.vers) + " is the average of its pieces' versatility.</p>" +
        '<ul class="info-pieces">' + look.items.map(function (i) {
          return '<li data-info="item:' + i.id + '">' + img(i) + "<div><b>" + esc(i.name) + "</b><span>" + esc(i.brand) + " · " + price(i, { change: false }) + "</span></div>" + vers(E.versatility(i).pct) + eco(i.eco) + "</li>";
        }).join("") + '</ul><p class="muted small">Tap a piece for its full story.</p></section></div>';
    }
    $("#infoBody").innerHTML = html;
    var dlg = $("#info");
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  }
  function initInfo() {
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-info]");
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      openInfo(b.dataset.info);
    }, true);
    var dlg = $("#info");
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg || e.target.closest("[data-close]")) { dlg.close(); return; }
      var p = e.target.closest("[data-piece]");
      if (p) { dlg.close(); openPiece(p.dataset.piece); }
    });
  }

  // ---------- piece detail ----------
  var FORMALITY = ["", "Laid-back", "Easy", "Polished", "Refined", "Black-tie ready"];
  function openPiece(id) {
    var it = E.byId[id], v = E.versatility(it);
    var near = state.stores.filter(function (s) { return s.brand === it.brand; }).slice(0, 2);
    var inLook = state.builder[it.cat] === it.id;
    $("#pieceBody").innerHTML =
      '<div class="piece-grid"><div class="piece-art">' + img(it) + "</div>" +
      '<div class="piece-info"><button class="close" type="button" data-close aria-label="Close">×</button>' +
        '<div><span class="brand">' + esc(it.brand) + "</span><h2>" + esc(it.name) + "</h2></div>" +
        '<div class="piece-price">' + price(it) + "</div>" + availability(it) +
        '<p class="piece-source">Sold on <a href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(domain(it.url)) + " ↗</a> · price checked " + fmtDate(it.checked || it.captured || D.updated) +
          (it.firstSeen && it.firstPrice !== it.listPrice ? " · first seen at " + money(it.firstPrice, it.currency) + " on " + fmtDate(it.firstSeen) : "") + "</p>" +
        '<div class="piece-marks">' + marks(it.eco, v.pct, "item:" + it.id) + '<span class="chips small">' + it.styles.map(function (s) { return '<span class="chip tag">' + s + "</span>"; }).join("") + "</span></div>" +
        '<dl class="facts"><div><dt>Colour</dt><dd>' + esc(it.color) + "</dd></div><div><dt>Made of</dt><dd>" + esc(it.material) + "</dd></div>" +
          "<div><dt>Mood</dt><dd>" + FORMALITY[it.formality] + "</dd></div><div><dt>Cut for</dt><dd>" + esc(it.gender === "men" ? "Menswear" : it.gender === "women" ? "Womenswear" : "Everyone") + "</dd></div></dl>" +
        '<div><span class="label">Pairs beautifully with</span><div class="pairs">' + v.best.map(function (b) { return tile(b); }).join("") + "</div></div>" +
        greenerPieces(it) +
        (near.length ? '<div><span class="label">' + esc(it.brand) + " stores near you</span>" + near.map(function (s) {
          return '<p class="small" style="margin:4px 0">' + esc(s.name) + (s.mall ? " · " + esc(s.mall) : "") + " · " + dist(s.km) + ' · <a href="' + mapsDirections(state.origin, s) + '" target="_blank" rel="noopener">Directions ↗</a></p>';
        }).join("") + "</div>" : "") +
        '<div class="piece-actions"><button class="btn btn-sky" type="button" data-add="' + it.id + '">' + (inLook ? "Remove from my look" : "Add to my look") + '</button>' +
          '<a class="btn btn-ghost" href="' + esc(it.url) + '" target="_blank" rel="noopener">View on ' + esc(domain(it.url)) + " ↗</a></div>" +
      "</div></div>";
    var dlg = $("#piece");
    if (!dlg.open) dlg.showModal();
    $(".piece-info", dlg).scrollTop = 0;
  }
  function initPiece() {
    var dlg = $("#piece");
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg || e.target.closest("[data-close]")) { dlg.close(); return; }
      if (e.target.closest("a")) return;
      var add = e.target.closest("[data-add]");
      if (add) { toggleInLook(add.dataset.add); dlg.close(); toast("Your look in the Atelier has been updated"); return; }
      var p = e.target.closest("[data-piece]");
      if (p) openPiece(p.dataset.piece);
    });
  }

  // ---------- my jams ----------
  function initJams() {
    var dlg = $("#jams");
    $("#jStyles").innerHTML = D.styles.map(function (s) { return '<button type="button" class="chip" data-style="' + s + '" aria-pressed="false">' + s + "</button>"; }).join("");
    $("#jBrands").innerHTML = D.brands.map(function (b) {
      return '<label><input type="checkbox" value="' + esc(b.name) + '"> ' + esc(b.name) + " <small>" + b.count + " pieces</small></label>";
    }).join("");
    $("#jAvoid").innerHTML = D.families.map(function (f) { return '<button type="button" class="chip" data-fam="' + f.id + '" aria-pressed="false">' + esc(f.label) + "</button>"; }).join("");
    $("#jSize").innerHTML = D.sizes.letter.map(function (s) { return "<option>" + s + "</option>"; }).join("");
    $("#jShoe").innerHTML = D.sizes.eu.map(function (s) { return "<option>" + s + "</option>"; }).join("");
    [$("#jStyles"), $("#jAvoid")].forEach(function (box) {
      box.addEventListener("click", function (e) {
        var b = e.target.closest(".chip"); if (b) b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      });
    });
    $("#jWear").addEventListener("click", function (e) {
      var b = e.target.closest("[data-wear]"); if (!b) return;
      $$("#jWear .chip").forEach(function (c) { c.setAttribute("aria-pressed", String(c === b)); });
    });
    var outs = function () {
      $("#jBudgetOut").textContent = eur(+$("#jBudget").value);
      $("#jEcoOut").textContent = $("#jEco").value + "%";
    };
    $("#jBudget").addEventListener("input", outs);
    $("#jEco").addEventListener("input", outs);

    function fill(j) {
      $$("#jWear .chip").forEach(function (c) { c.setAttribute("aria-pressed", String(c.dataset.wear === j.wear)); });
      $("#jBudget").value = j.budget; $("#jEco").value = j.ecoMin; outs();
      $$("#jStyles .chip").forEach(function (c) { c.setAttribute("aria-pressed", String(j.styles.indexOf(c.dataset.style) > -1)); });
      $$("#jBrands input").forEach(function (c) { c.checked = !j.brands.length || j.brands.indexOf(c.value) > -1; });
      $$("#jAvoid .chip").forEach(function (c) { c.setAttribute("aria-pressed", String(j.avoid.indexOf(c.dataset.fam) > -1)); });
      $("#jSize").value = j.size; $("#jShoe").value = j.shoe; $("#jFit").value = j.fit;
    }
    function read() {
      var brands = $$("#jBrands input:checked").map(function (c) { return c.value; });
      var wear = $('#jWear .chip[aria-pressed="true"]');
      return {
        wear: wear ? wear.dataset.wear : "all",
        budget: +$("#jBudget").value, ecoMin: +$("#jEco").value,
        styles: $$('#jStyles .chip[aria-pressed="true"]').map(function (c) { return c.dataset.style; }),
        brands: brands.length === D.brands.length ? [] : brands,
        avoid: $$('#jAvoid .chip[aria-pressed="true"]').map(function (c) { return c.dataset.fam; }),
        size: $("#jSize").value, shoe: $("#jShoe").value, fit: $("#jFit").value
      };
    }
    $("#openJams").addEventListener("click", function () { fill(store.jams); dlg.showModal(); });
    $("#jReset").addEventListener("click", function () { fill(DEFAULT_JAMS); });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close("cancel"); });
    $("#jamsForm").addEventListener("submit", function (e) {
      var submitter = e.submitter;
      if (!submitter || submitter.value !== "save") return;
      if (!$$("#jBrands input:checked").length) { e.preventDefault(); toast("Choose at least one brand to shop"); return; }
      store.jams = read(); store.jamsAt = Date.now(); save();
      state.deck = []; fillDeck(); renderDeck(); state.shown = PAGE; renderCatalogue(); renderBuilder();
      toast("Your jams are saved: the Edit has been re-curated");
    });
  }

  // ---------- account ----------
  var me = null;
  function mergeProgress(cloud) {
    if (!cloud) return;
    var keys = {};
    store.wardrobe.forEach(function (w) { keys[w.key] = 1; });
    (cloud.wardrobe || []).forEach(function (w) {
      if (!keys[w.key] && w.ids.every(function (id) { return E.byId[id]; })) store.wardrobe.push(w);
    });
    store.wardrobe.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    if ((cloud.kept || 0) + (cloud.passed || 0) > store.kept + store.passed) {
      store.taste = cloud.taste || {}; store.kept = cloud.kept || 0; store.passed = cloud.passed || 0; store.hits = cloud.hits || 0;
    }
    store.seen = Object.assign({}, cloud.seen || {}, store.seen);
    if ((cloud.jamsAt || 0) > (store.jamsAt || 0)) { store.jams = Object.assign(clone(DEFAULT_JAMS), cloud.jams); store.jamsAt = cloud.jamsAt; }
  }
  function renderAccountButton() {
    $("#accountLabel").textContent = me ? me.name.split(" ")[0] : "Sign in";
    $("#accountAvatar").textContent = me ? me.name.charAt(0).toUpperCase() : "";
    $("#accountAvatar").style.backgroundImage = me && me.photo ? "url('" + me.photo + "')" : "";
    $("#openAccount").classList.toggle("signed-in", Boolean(me));
  }
  function renderAccount() {
    var body = $("#accountBody");
    if (me) {
      body.innerHTML = '<p class="account-who"><span class="avatar big" style="' + (me.photo ? "background-image:url('" + esc(me.photo) + "')" : "") + '">' + (me.photo ? "" : esc(me.name.charAt(0))) + "</span>" +
        "<span><b>" + esc(me.name) + "</b>" + esc(me.email || "") + "</span></p>" +
        '<p class="muted small">Your wardrobe (' + store.wardrobe.length + " looks), taste profile and jams are saved to your account and follow you to any device. Your location never leaves this device.</p>" +
        '<button class="btn btn-ghost" type="button" data-signout>Sign out</button>';
      return;
    }
    body.innerHTML = '<p class="muted">Save your wardrobe, your taste profile and your jams, and pick up where you left off on any device.</p>' +
      '<div class="providers">' + A.providers().map(function (p) {
        return '<button class="btn provider" type="button" data-provider="' + p.id + '"><span class="p-mark">' + p.label.charAt(0) + "</span>Continue with " + p.label + "</button>";
      }).join("") + "</div>" +
      (A.configured ? "" : '<p class="note">Sign-in isn\'t switched on in this demo yet. It needs a free Firebase project (5-minute setup, see the README). Until then, your progress is saved on this device.</p>') +
      '<button class="btn btn-link" type="button" data-close>Continue as guest</button>';
  }
  function initAccount() {
    var dlg = $("#account");
    closeOnBackdrop(dlg);
    $("#openAccount").addEventListener("click", function () { renderAccount(); dlg.showModal(); });
    dlg.addEventListener("click", function (e) {
      var p = e.target.closest("[data-provider]");
      if (p) {
        if (!A.configured) { toast("Sign-in needs a Firebase project first: see the README"); return; }
        A.signIn(p.dataset.provider).catch(function (err) { toast("Sign-in didn't finish: " + (err && err.code || "try again")); });
      }
      if (e.target.closest("[data-signout]")) A.signOut().then(function () { dlg.close(); toast("Signed out. Your progress stays on this device"); });
    });
    A.onChange(function (user, cloud) {
      me = user;
      if (user) {
        mergeProgress(cloud); save();
        renderWardrobe(); renderShoppingFor(); renderTaste(); state.deck = []; fillDeck(); renderDeck();
        toast("Welcome, " + user.name.split(" ")[0] + ". Your progress is synced");
        if (dlg.open) renderAccount();
      }
      renderAccountButton();
    });
    renderAccountButton();
  }

  // ---------- boot ----------
  renderFacts(); renderSources();
  initMuse(); initLookbook(); initEdit(); initAtelier(); initWardrobe(); initStores(); initInfo(); initGreener(); initPiece(); initJams(); initAccount();
  startHero();
  // Deep links into the lookbook: #lookbook/icons, #lookbook/person/zendaya, #lookbook/trend/<id>.
  (function openFromHash() {
    var m = location.hash.match(/^#lookbook(?:\/(\w+))?(?:\/([\w-]+))?/);
    if (!m) return;
    openLookbook("browse");
    if (m[1] === "person" || m[1] === "trend") state.lb.view = { type: m[1], id: m[2] };
    else if (m[1]) state.lb.tab = m[1];
    renderLookbook();
  })();
  fillDeck(); renderDeck(); renderTaste();
  renderCatalogue(); renderBuilder(); renderWardrobe(); renderShoppingFor();
})();
