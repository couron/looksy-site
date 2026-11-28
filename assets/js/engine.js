/*
 * looksy — the stylist engine (runs entirely in the browser).
 *
 * pair()        how well two pieces work together (colour harmony, shared style, formality)
 * versatility() how many pieces across the catalogue an item pairs well with
 * generate()    builds outfit proposals, ranked by cohesion + learned taste + the muse
 * learn()       updates the taste profile from every keep / pass swipe
 * readImage()   extracts a colour palette and style hints from a reference picture
 * ecoLevel()    turns a sustainability score into the leaf marker's level
 *
 * This is a heuristic stand-in for the future fashion AI: swap these functions
 * for API calls without touching the UI.
 */
window.LooksyEngine = (function () {
  var D = window.LOOKSY_DATA;
  var G = window.LooksyColor;
  var byId = {};
  D.items.forEach(function (it) { byId[it.id] = it; });

  // Most high-street pieces are neutral, so "pairs well" has to mean a strong match.
  var PAIR_GOOD = 0.86;

  // ---------- colour ----------
  function hsl(hex) {
    var c = G.hexToRgb(hex).map(function (v) { return v / 255; });
    var max = Math.max.apply(null, c), min = Math.min.apply(null, c);
    var l = (max + min) / 2, h = 0, s = 0, d = max - min;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === c[0]) h = ((c[1] - c[2]) / d) % 6;
      else if (max === c[1]) h = (c[2] - c[0]) / d + 2;
      else h = (c[0] - c[1]) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h: h, s: s, l: l };
  }
  function rgbDist(a, b) {
    var x = G.hexToRgb(a), y = G.hexToRgb(b);
    return Math.sqrt(Math.pow(x[0] - y[0], 2) + Math.pow(x[1] - y[1], 2) + Math.pow(x[2] - y[2], 2));
  }
  function colourHarmony(a, b) {
    if (a.neutral && b.neutral) return 0.9;
    if (a.neutral || b.neutral) return 0.95;
    var d = Math.abs(hsl(a.hex).h - hsl(b.hex).h);
    d = Math.min(d, 360 - d);
    if (d < 35) return 0.85;            // analogous
    if (d > 150 && d < 210) return 0.72; // complementary
    return 0.4;                          // clashing
  }

  // ---------- pairing ----------
  function sameWearer(a, b) {
    return !a.gender || !b.gender || a.gender === "unisex" || b.gender === "unisex" || a.gender === b.gender;
  }
  function compatibleCats(a, b) {
    if (a.cat === b.cat || !sameWearer(a, b)) return false;
    if (a.cat === "dress" && (b.cat === "top" || b.cat === "bottom")) return false;
    if (b.cat === "dress" && (a.cat === "top" || a.cat === "bottom")) return false;
    return true;
  }
  function pair(a, b) {
    var shared = a.styles.filter(function (s) { return b.styles.indexOf(s) > -1; }).length;
    var style = shared ? Math.min(1, 0.65 + 0.2 * shared) : 0.25;
    var formality = 1 - Math.abs(a.formality - b.formality) / 4;
    return 0.45 * colourHarmony(a, b) + 0.35 * style + 0.2 * formality;
  }

  var versCache = {};
  function versatility(item) {
    if (versCache[item.id]) return versCache[item.id];
    var pool = D.items.filter(function (o) { return compatibleCats(item, o); });
    var good = pool.filter(function (o) { return pair(item, o) >= PAIR_GOOD; });
    var best = pool.slice().sort(function (x, y) { return pair(item, y) - pair(item, x); }).slice(0, 4);
    var pct = pool.length ? Math.round((good.length / pool.length) * 100) : 0;
    var verdict = pct >= 70 ? "A wardrobe workhorse — it plays well with almost everything."
      : pct >= 45 ? "A reliable team player across many looks."
      : "A statement piece — let neutrals do the talking around it.";
    versCache[item.id] = { pct: pct, count: good.length, pool: pool.length, best: best, verdict: verdict };
    return versCache[item.id];
  }

  // ---------- sustainability marker ----------
  function ecoLevel(score) {
    if (score >= 60) return { id: "fresh", label: "Greener choice" };
    if (score >= 40) return { id: "mid", label: "Middle ground" };
    return { id: "low", label: "Higher impact" };
  }

  // ---------- outfits ----------
  function cohesion(items) {
    var sum = 0, n = 0;
    for (var i = 0; i < items.length; i++)
      for (var j = i + 1; j < items.length; j++) { sum += pair(items[i], items[j]); n++; }
    return n ? sum / n : 0;
  }
  function summary(items) {
    var price = items.reduce(function (s, it) { return s + it.price; }, 0);
    var eco = price ? Math.round(items.reduce(function (s, it) { return s + it.eco * it.price; }, 0) / price) : 0;
    var vers = items.length ? Math.round(items.reduce(function (s, it) { return s + versatility(it).pct; }, 0) / items.length) : 0;
    var approx = items.some(function (it) { return it.approx; });
    return { price: price, approx: approx, eco: eco, vers: vers, cohesion: Math.round(cohesion(items) * 100) };
  }
  function verdictWord(c) {
    return c >= 82 ? "Harmonious" : c >= 72 ? "Well-composed" : c >= 62 ? "Promising" : "Daring";
  }

  function reasons(items) {
    var out = [];
    var neutrals = items.filter(function (i) { return i.neutral; }).length;
    if (neutrals === items.length) out.push("All neutrals — endlessly re-wearable");
    var counts = {};
    items.forEach(function (i) { i.styles.forEach(function (s) { counts[s] = (counts[s] || 0) + 1; }); });
    var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    if (top && counts[top] >= 2) out.push("A shared " + top + " spirit runs through it");
    var accents = items.filter(function (i) { return !i.neutral; });
    if (accents.length === 1) out.push("One " + accents[0].color.toLowerCase() + " accent carries the look");
    var brands = items.map(function (i) { return i.brand; }).filter(function (b, i, a) { return a.indexOf(b) === i; });
    if (brands.length >= 3) out.push("Mixes " + brands.length + " houses — a true high-street edit");
    return out.slice(0, 2);
  }

  // ---------- outfit names ----------
  // Names are composed from the look's own character: its strongest style, its colours, the season its
  // layers suggest and how dressed-up it is. Six patterns and mood-specific word pools give thousands
  // of combinations; the same look always gets the same name, and recent names are never reused.
  var WORDS = {
    adj: {
      minimal: ["Quiet", "Clean", "Pared-back", "Still", "Hushed", "Crisp", "Understated", "Nordic", "Gallery", "Paper"],
      classic: ["Tailored", "Heritage", "Old-School", "Ivy", "Grand", "Gentle", "Library", "Embassy", "Riviera", "Sunday-Best"],
      street: ["Downtown", "Off-Duty", "Concrete", "Late-Night", "Skate-Park", "Rooftop", "Underground", "Block-Party", "Neon", "Subway"],
      romantic: ["Velvet", "Moonlit", "Silken", "Blushing", "Candlelit", "Lovestruck", "Petal", "Starry-Eyed", "Rosewater", "Serenade"],
      boho: ["Sun-Kissed", "Wandering", "Golden-Hour", "Meadow", "Desert", "Driftwood", "Barefoot", "Gypsy-Set", "Wildflower", "Canyon"],
      sporty: ["Fast-Lane", "Track-Side", "Weekend", "Kinetic", "Breakaway", "Morning-Run", "Courtside", "Overtime", "Fresh-Air", "Free-Kick"],
      edgy: ["Midnight", "Electric", "Smoke-Filled", "Backstage", "Rebel", "Static", "Afterhours", "Leather-Bound", "Thunder", "Graphite"]
    },
    noun: {
      minimal: ["Edit", "Silence", "Outline", "Study", "Draft", "Haiku", "Canvas", "Margin", "Pause", "Line"],
      classic: ["Promenade", "Matinée", "Overture", "Rendezvous", "Portrait", "Invitation", "Toast", "Regatta", "Salon", "Memoir"],
      street: ["Anthem", "Crossing", "Mixtape", "Cypher", "Corner", "Run", "Remix", "Tag", "Detour", "Block"],
      romantic: ["Reverie", "Sonnet", "Love Letter", "Serenade", "Daydream", "Waltz", "Valentine", "Secret", "Rose", "Lullaby"],
      boho: ["Wander", "Festival", "Caravan", "Harvest", "Pilgrimage", "Bonfire", "Sun Dance", "Road Trip", "Dune", "Picnic"],
      sporty: ["Sprint", "Rally", "Lap", "Kick-Off", "Relay", "Warm-Up", "Comeback", "Breakaway", "Set Point", "Finish Line"],
      edgy: ["Nocturne", "Riot", "Encore", "Blackout", "Static", "Feedback", "Afterparty", "Eclipse", "Spark", "Undertow"]
    },
    place: {
      minimal: ["Copenhagen", "Kyoto", "Stockholm", "Antwerp", "Helsinki"], classic: ["Paris", "Milan", "Kensington", "Vienna", "Capri"],
      street: ["Brooklyn", "Shibuya", "Shoreditch", "Kreuzberg", "Seoul"], romantic: ["Montmartre", "Verona", "Lisbon", "Prague", "Amalfi"],
      boho: ["Tulum", "Ibiza", "Marrakech", "Byron Bay", "Joshua Tree"], sporty: ["Venice Beach", "Barcelona", "Melbourne", "Malibu", "Oslo"],
      edgy: ["Berlin", "Camden", "Detroit", "Bushwick", "Riga"]
    },
    texture: ["Smoke", "Brass", "Velvet", "Lace", "Linen", "Honey", "Rain", "Frost", "Gold", "Suede", "Silk", "Ember",
      "Sea Salt", "Moss", "Pearl", "Thunder", "Cream", "Ash", "Amber", "Denim"],
    time: { winter: ["First Snow", "Frost", "Midwinter", "Fireside"], autumn: ["Late October", "Rainy Tuesday", "Harvest Moon", "First Frost"],
      summer: ["High Noon", "Midsummer", "Golden Hour", "Heatwave"], any: ["Sunday", "Midnight", "Dawn", "Twilight", "Rush Hour", "Last Call"] }
  };
  var COLOUR_WORDS = [
    ["#151515", "Ink"], ["#2b2b2b", "Charcoal"], ["#6e6e6e", "Pewter"], ["#c9c9c9", "Silver"], ["#f2efe8", "Ivory"],
    ["#e6dcc8", "Oat"], ["#c9b08a", "Sand"], ["#b98a5e", "Camel"], ["#6b4e32", "Espresso"], ["#4a3022", "Cocoa"],
    ["#8c3b2a", "Rust"], ["#5a2a33", "Burgundy"], ["#d9a5a0", "Blush"], ["#b9a9d6", "Lilac"], ["#2a3550", "Navy"],
    ["#3c5a8c", "Cobalt"], ["#7fa3c8", "Chambray"], ["#9cc3e6", "Sky"], ["#4a6b4a", "Forest"], ["#8a9a7e", "Sage"],
    ["#5a5e45", "Olive"], ["#d8c27a", "Mustard"], ["#c94f6d", "Raspberry"], ["#e0b15a", "Honey"]
  ];
  var recentNames = {};
  function colourWord(hex) {
    var best = COLOUR_WORDS[0], d = 1e9;
    COLOUR_WORDS.forEach(function (c) { var x = rgbDist(hex, c[0]); if (x < d) { d = x; best = c; } });
    return best[1];
  }
  function mood(items) {
    var counts = {};
    items.forEach(function (i) { i.styles.forEach(function (s, n) { counts[s] = (counts[s] || 0) + (n === 0 ? 2 : 1); }); });
    var style = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0] || "minimal";
    var types = items.map(function (i) { return i.type; });
    var season = /coat/.test(types.join()) || items.some(function (i) { return /puffer|wool|knit|boots/i.test(i.name); }) ? "winter"
      : /jacket|blazer/.test(types.join()) ? "autumn" : /shorts/.test(types.join()) || items.some(function (i) { return /linen|sandal/i.test(i.name); }) ? "summer" : "any";
    var accent = items.filter(function (i) { return !i.neutral; })[0] || items.slice().sort(function (a, b) { return b.price - a.price; })[0];
    return { style: style, season: season, colour: colourWord(accent.hex), dressy: items.reduce(function (s, i) { return s + i.formality; }, 0) / items.length };
  }
  function composeName(m, h) {
    var pick = function (list, salt) { return list[(h >>> salt) % list.length]; };
    var adj = WORDS.adj[m.style], noun = WORDS.noun[m.style], place = WORDS.place[m.style];
    var time = WORDS.time[m.season].concat(WORDS.time.any);
    switch (h % 6) {
      case 0: return "The " + pick(adj, 3) + " " + pick(noun, 7);
      case 1: return pick(time, 5) + " in " + pick(place, 9);
      case 2: return pick(place, 4) + " " + pick(noun, 11);
      case 3: return m.colour + " & " + pick(WORDS.texture, 6);
      case 4: return "A " + (m.dressy >= 3 ? "Study" : "Story") + " in " + m.colour;
      default: return pick(adj, 8) + " " + m.colour;
    }
  }
  function lookName(items) {
    var k = key(items), h = 0;
    k.split("").forEach(function (ch) { h = (h * 31 + ch.charCodeAt(0)) >>> 0; });
    var m = mood(items), name = composeName(m, h);
    for (var salt = 1; recentNames[name] && recentNames[name] !== k && salt < 12; salt++) {
      name = composeName(m, (h ^ (salt * 2654435761)) >>> 0);
    }
    recentNames[name] = k;
    return name;
  }
  function key(items) { return items.map(function (i) { return i.id; }).sort().join("+"); }

  // ---------- preferences ("My jams") ----------
  function wearerOk(item, jams) {
    if (!jams || !jams.wear || jams.wear === "all") return true;
    return !item.gender || item.gender === "unisex" || item.gender === jams.wear;
  }
  function allowed(item, jams) {
    if (!jams) return true;
    if (jams.brands && jams.brands.length && jams.brands.indexOf(item.brand) === -1) return false;
    // "Only what I can buy near me": the brand must have a store around the visitor.
    if (jams.nearOnly && jams.near && !jams.near[item.brand]) return false;
    if (jams.avoid && jams.avoid.indexOf(item.fam) > -1) return false;
    return wearerOk(item, jams);
  }

  // ---------- taste learning ----------
  function features(item) {
    return ["brand:" + item.brand, "fam:" + item.fam, "type:" + item.type]
      .concat(item.styles.map(function (s) { return "style:" + s; }));
  }
  function learn(taste, items, liked) {
    var delta = liked ? 1 : -0.6;
    items.forEach(function (it) {
      features(it).forEach(function (f) { taste[f] = Math.round(((taste[f] || 0) + delta) * 100) / 100; });
    });
    return taste;
  }
  function tasteScore(taste, items, jams) {
    var x = 0;
    items.forEach(function (it) {
      features(it).forEach(function (f) { x += taste[f] || 0; });
      if (jams && jams.styles) it.styles.forEach(function (s) { if (jams.styles.indexOf(s) > -1) x += 0.8; });
    });
    x = x / (items.length * 3);
    return (Math.tanh(x) + 1) / 2;
  }
  function tasteHighlights(taste) {
    var entries = Object.keys(taste).map(function (k) { return [k, taste[k]]; }).filter(function (e) { return e[1] !== 0; });
    entries.sort(function (a, b) { return b[1] - a[1]; });
    var label = function (k) {
      var p = k.split(":");
      if (p[0] === "fam") { var f = D.families.filter(function (x) { return x.id === p[1]; })[0]; return f ? f.label : p[1]; }
      return p[1];
    };
    return {
      loves: entries.filter(function (e) { return e[1] > 0; }).slice(0, 6).map(function (e) { return { label: label(e[0]), kind: e[0].split(":")[0], w: e[1] }; }),
      avoids: entries.filter(function (e) { return e[1] < 0; }).reverse().slice(0, 4).map(function (e) { return { label: label(e[0]), kind: e[0].split(":")[0], w: e[1] }; })
    };
  }

  // ---------- muse ----------
  function museScore(muse, items) {
    if (!muse) return 0.5;
    var colour = 0.5, style = 0.5;
    if (muse.palette && muse.palette.length) {
      colour = muse.palette.reduce(function (s, hex) {
        var d = Math.min.apply(null, items.map(function (i) { return rgbDist(hex, i.hex); }));
        return s + Math.max(0, 1 - d / 180);
      }, 0) / muse.palette.length;
    }
    if (muse.styles && muse.styles.length) {
      style = items.filter(function (i) { return i.styles.some(function (s) { return muse.styles.indexOf(s) > -1; }); }).length / items.length;
    }
    return 0.5 * colour + 0.5 * style;
  }

  var KEYWORDS = {
    minimal: ["minimal", "clean", "simple", "capsule", "neutral", "scandi", "quiet", "monochrome", "basic"],
    classic: ["classic", "office", "tailored", "smart", "preppy", "old money", "elegant", "timeless", "parisian", "work", "blazer", "shirt"],
    street: ["street", "oversized", "baggy", "skate", "urban", "downtown", "90s", "y2k", "cargo", "denim", "bomber", "cap"],
    romantic: ["romantic", "soft", "feminine", "lace", "satin", "date", "pastel", "lilac", "pink", "bow", "dress", "cardigan"],
    boho: ["boho", "linen", "summer", "beach", "coastal", "vintage", "earthy", "relaxed", "holiday", "check"],
    sporty: ["sport", "gym", "athleisure", "running", "active", "hoodie", "trainer", "sneaker", "comfy"],
    edgy: ["edgy", "black", "leather", "rock", "grunge", "night", "party", "dark", "goth", "punk", "boots"]
  };
  var COLOURS = { black: "#151515", white: "#F2F0EA", cream: "#EDE6D8", beige: "#D9CDB8", camel: "#B98A5E", brown: "#5A3A2A", grey: "#8A8A8A", gray: "#8A8A8A", navy: "#2A3550", blue: "#3C5A8C", denim: "#3C4F6E", green: "#4A6B4A", olive: "#5A5E45", sage: "#8A9A7E", pink: "#D9A5A0", rose: "#D9A5A0", lilac: "#B9A9D6", purple: "#4B2E3F", burgundy: "#5A2A33", red: "#8C2A2A", sky: "#9CC3E6" };

  function readText(text) {
    var t = (text || "").toLowerCase();
    var styles = Object.keys(KEYWORDS).filter(function (s) { return KEYWORDS[s].some(function (w) { return t.indexOf(w) > -1; }); });
    var palette = Object.keys(COLOURS).filter(function (c) { return new RegExp("\\b" + c + "\\b").test(t); }).map(function (c) { return COLOURS[c]; });
    return { styles: styles, palette: palette };
  }

  // Palette extraction: bucket pixels, keep the most frequent distinct colours.
  function readImage(img) {
    var size = 56, canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    var ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, size, size);
    var data = ctx.getImageData(0, 0, size, size).data, buckets = {};
    for (var i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      var k = [data[i] >> 4, data[i + 1] >> 4, data[i + 2] >> 4].join(",");
      var b = buckets[k] || (buckets[k] = { n: 0, r: 0, g: 0, b: 0 });
      b.n++; b.r += data[i]; b.g += data[i + 1]; b.b += data[i + 2];
    }
    var sorted = Object.keys(buckets).map(function (k) { var b = buckets[k]; return { n: b.n, hex: G.rgbToHex([b.r / b.n, b.g / b.n, b.b / b.n]) }; })
      .sort(function (a, b) { return b.n - a.n; });
    var palette = [];
    sorted.forEach(function (c) {
      if (palette.length < 5 && palette.every(function (p) { return rgbDist(p, c.hex) > 48; })) palette.push(c.hex);
    });
    var hs = palette.map(hsl), avgS = 0, avgL = 0;
    hs.forEach(function (x) { avgS += x.s / hs.length; avgL += x.l / hs.length; });
    var warm = hs.filter(function (x) { return x.h < 50 || x.h > 330; }).length / (hs.length || 1);
    var styles = [];
    if (avgS < 0.22) styles.push("minimal");
    if (avgL < 0.3) styles.push("edgy");
    if (warm > 0.5 && avgS < 0.5) styles.push("boho", "classic");
    if (avgS > 0.5) styles.push("street", "sporty");
    if (avgL > 0.62 && avgS >= 0.22) styles.push("romantic");
    if (!styles.length) styles.push("classic");
    return { palette: palette, styles: styles };
  }

  // ---------- generation ----------
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  function buckets(pool, wearer) {
    var by = { top: [], bottom: [], dress: [], outer: [], shoes: [], acc: [] };
    pool.forEach(function (i) {
      if (!i.gender || i.gender === "unisex" || i.gender === wearer) by[i.cat].push(i);
    });
    return by;
  }
  function viable(by) { return by.shoes.length && (by.dress.length || (by.top.length && by.bottom.length)); }

  function generate(opts) {
    var jams = opts.jams || {}, taste = opts.taste || {}, seen = opts.seen || {}, muse = opts.muse;
    var pool = D.items.filter(function (i) { return allowed(i, jams); });
    var wearers = (jams.wear && jams.wear !== "all" ? [jams.wear] : ["women", "men"])
      .map(function (w) { return { w: w, by: buckets(pool, w) }; })
      .filter(function (x) { return viable(x.by); });
    if (!wearers.length) return [];

    var candidates = [];
    for (var n = 0; n < 420; n++) {
      var by = pick(wearers).by, look = [];
      if (by.dress.length && (Math.random() < 0.3 || !by.top.length || !by.bottom.length)) look.push(pick(by.dress));
      else look.push(pick(by.top), pick(by.bottom));
      if (by.outer.length && Math.random() < 0.55) look.push(pick(by.outer));
      look.push(pick(by.shoes));
      if (by.acc.length && Math.random() < 0.5) look.push(pick(by.acc));
      var k = key(look);
      if (seen[k]) continue;
      var s = summary(look);
      if (jams.budget && s.price > jams.budget) continue;
      if (jams.ecoMin && s.eco < jams.ecoMin) continue;
      var score = 0.55 * cohesion(look) + 0.25 * tasteScore(taste, look, jams) + 0.2 * museScore(muse, look) + 0.02 * look.length + Math.random() * 0.04;
      candidates.push({ key: k, items: look, score: score });
    }
    candidates.sort(function (a, b) { return b.score - a.score; });
    // Keep a batch varied: skip a look that shares its core (top, bottom, dress) with one already picked.
    var out = [], used = {}, cores = {};
    var core = function (items) { return items.filter(function (i) { return /top|bottom|dress/.test(i.cat); }).map(function (i) { return i.id; }).sort().join("+"); };
    for (var pass = 0; pass < 2 && out.length < (opts.count || 6); pass++) {
      for (var c = 0; c < candidates.length && out.length < (opts.count || 6); c++) {
        var cand = candidates[c];
        if (used[cand.key] || (pass === 0 && cores[core(cand.items)])) continue;
        used[cand.key] = true; cores[core(cand.items)] = true;
        out.push(decorate(cand.items));
      }
    }
    return out;
  }

  var ORDER = { outer: 0, top: 1, dress: 1, bottom: 2, shoes: 3, acc: 4 };
  function decorate(items) {
    items = items.slice().sort(function (a, b) { return ORDER[a.cat] - ORDER[b.cat]; });
    var s = summary(items);
    return { key: key(items), ids: items.map(function (i) { return i.id; }), items: items, name: lookName(items), stats: s, verdict: verdictWord(s.cohesion), reasons: reasons(items) };
  }
  function fromIds(ids) { return decorate(ids.map(function (id) { return byId[id]; }).filter(Boolean)); }

  // ---------- greener swaps ----------
  // A lookalike that is meaningfully more sustainable: same kind of piece and wearer, a close colour and
  // shared style, and it still pairs well with the rest of the outfit.
  var MIN_GAIN = 10;
  function lookalike(a, b) {
    var colour = Math.max(0, 1 - rgbDist(a.hex, b.hex) / 200);
    var shared = a.styles.filter(function (s) { return b.styles.indexOf(s) > -1; }).length;
    var style = shared ? Math.min(1, 0.5 + 0.25 * shared) : 0;
    return 0.4 * colour + 0.3 * style + 0.2 * (a.type === b.type ? 1 : 0) + 0.1 * (1 - Math.abs(a.formality - b.formality) / 4);
  }
  function greenerFor(item, others, jams) {
    others = (others || []).filter(function (o) { return o.id !== item.id; });
    return D.items.filter(function (c) {
      return c.cat === item.cat && c.id !== item.id && c.eco >= item.eco + MIN_GAIN && c.fibres && c.fibres.length &&
        (item.cat !== "acc" && item.cat !== "shoes" || c.type === item.type) && // a bag for a bag, boots for boots
        sameWearer(c, item) && allowed(c, jams);
    }).map(function (c) {
      var alike = lookalike(item, c);
      var fit = others.length ? others.reduce(function (s, o) { return s + pair(c, o); }, 0) / others.length : 0.8;
      return { item: c, gain: c.eco - item.eco, alike: alike, fit: fit, score: 0.5 * alike + 0.3 * fit + 0.2 * Math.min(1, (c.eco - item.eco) / 40) };
    }).filter(function (s) { return s.alike >= 0.45; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
  }
  // For a whole look: the single swap that lifts the look's (price-weighted) score the most.
  function greenerLook(items, jams) {
    var base = summary(items).eco, options = [];
    items.forEach(function (it) {
      greenerFor(it, items, jams).forEach(function (s) {
        var swapped = items.map(function (x) { return x.id === it.id ? s.item : x; });
        options.push({ from: it, to: s.item, gain: s.gain, alike: s.alike, fit: s.fit, look: decorate(swapped), lookGain: summary(swapped).eco - base });
      });
    });
    return options.filter(function (o) { return o.lookGain > 0; })
      .sort(function (a, b) { return (b.lookGain + 10 * b.alike) - (a.lookGain + 10 * a.alike); })
      .filter(function (o, i, all) { return all.findIndex(function (x) { return x.from.id === o.from.id; }) === i; }) // one idea per piece
      .slice(0, 3);
  }

  return {
    byId: byId, pair: pair, compatibleCats: compatibleCats, versatility: versatility, summary: summary, verdictWord: verdictWord,
    allowed: allowed, learn: learn, tasteScore: tasteScore, tasteHighlights: tasteHighlights, readText: readText, readImage: readImage,
    generate: generate, decorate: decorate, fromIds: fromIds, reasons: reasons, ecoLevel: ecoLevel, PAIR_GOOD: PAIR_GOOD,
    greenerFor: greenerFor, greenerLook: greenerLook, mood: mood
  };
})();
