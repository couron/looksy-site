/*
 * looksy — real stores around the visitor, from OpenStreetMap.
 *
 * Overpass (overpass-api.de)  chain stores + malls in ONE request (preferred), and independent boutiques
 * Photon (photon.komoot.io)   address search, and the fallback store search (one request per brand)
 *
 * Both are free, key-less and CORS-enabled, and both are sometimes busy, so every call has a
 * fallback. Results are cached in the browser so a returning visitor doesn't hit the services again.
 */
window.LooksyPlaces = (function () {
  var PHOTON = "https://photon.komoot.io";
  var OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
  var SHOP_KINDS = ["clothes", "shoes", "boutique", "fashion", "fashion_accessories", "bag", "department_store"];

  function cacheGet(k) { try { var v = JSON.parse(localStorage.getItem("looksy:geo:" + k) || "null"); return v && Date.now() - v.t < 7 * 864e5 ? v.d : null; } catch (e) { return null; } }
  function cacheSet(k, d) { try { localStorage.setItem("looksy:geo:" + k, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {} }

  function fetchJSON(url, opts, ms) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, ms || 15000);
    return fetch(url, Object.assign({ signal: ctrl && ctrl.signal }, opts || {})).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }, function (e) { clearTimeout(timer); throw e; });
  }

  // Photon rate-limits bursts (a throttled reply arrives without CORS headers), so requests go
  // through a small queue — two at a time — and are retried with a growing pause.
  var queue = [], active = 0, MAX_ACTIVE = 2;
  function pump() {
    while (active < MAX_ACTIVE && queue.length) {
      var job = queue.shift();
      active++;
      job().then(done, done);
    }
  }
  function done() { active--; pump(); }
  function getJSON(url, opts, ms) {
    return new Promise(function (resolve, reject) {
      var attempt = 0;
      function run() {
        return fetchJSON(url, opts, ms).then(resolve, function (err) {
          if (++attempt > 2) { reject(err); return; }
          setTimeout(function () { queue.push(run); pump(); }, 1200 * attempt);
        });
      }
      queue.push(run); pump();
    });
  }

  function km(a, b) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }
  function bbox(o, r) {
    var dLat = r / 110.574, dLng = r / (111.32 * Math.cos(o.lat * Math.PI / 180));
    return [o.lng - dLng, o.lat - dLat, o.lng + dLng, o.lat + dLat].map(function (v) { return v.toFixed(4); }).join(",");
  }
  function label(p) {
    var parts = [p.name, [p.street, p.housenumber].filter(Boolean).join(" "), p.city || p.town || p.village, p.country];
    return parts.filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join(", ");
  }
  function street(p) { return [p.street, p.housenumber].filter(Boolean).join(" ") || p.district || p.city || ""; }

  // Address search for the "change location" box: Photon first, Nominatim if Photon is down.
  // (Nominatim is only called on a visitor's own search, one request at a time, per its usage policy.)
  var NOMINATIM = "https://nominatim.openstreetmap.org";
  function geocode(q) {
    return getJSON(PHOTON + "/api/?q=" + encodeURIComponent(q) + "&limit=5&lang=en").then(function (d) {
      return d.features.map(function (f) {
        return { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], label: label(f.properties) };
      });
    }).catch(function () {
      return fetchJSON(NOMINATIM + "/search?format=jsonv2&limit=5&accept-language=en&q=" + encodeURIComponent(q)).then(function (d) {
        return d.map(function (r) { return { lat: +r.lat, lng: +r.lon, label: r.display_name }; });
      });
    });
  }
  function reverse(o) {
    return getJSON(PHOTON + "/reverse?lat=" + o.lat + "&lon=" + o.lng + "&limit=1&lang=en").then(function (d) {
      var p = d.features[0] && d.features[0].properties;
      return p ? [p.city || p.town || p.village || p.name, p.country].filter(Boolean).join(", ") : "";
    }).catch(function () {
      return fetchJSON(NOMINATIM + "/reverse?format=jsonv2&zoom=10&accept-language=en&lat=" + o.lat + "&lon=" + o.lng).then(function (r) {
        var a = r.address || {};
        return [a.city || a.town || a.village || r.name, a.country].filter(Boolean).join(", ");
      });
    });
  }

  // A sensible starting point before the visitor shares a location: the city in their time zone.
  function guessOrigin() {
    var tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    var city = tz.split("/").pop().replace(/_/g, " ");
    if (!city || /^(UTC|GMT)/.test(city)) city = "London";
    var cached = cacheGet("tz:" + city);
    if (cached) return Promise.resolve(cached);
    return geocode(city).then(function (r) {
      var o = r[0] ? { lat: r[0].lat, lng: r[0].lng, label: r[0].label, real: false } : null;
      if (o) cacheSet("tz:" + city, o);
      return o;
    });
  }

  // Brand stores: one Photon search per brand, restricted to a box around the visitor.
  function brandStores(origin, brand, radius) {
    var url = PHOTON + "/api/?q=" + encodeURIComponent(brand) + "&bbox=" + bbox(origin, radius) + "&limit=25&osm_tag=shop&lang=en";
    var want = brand.toLowerCase();
    // Short names ("House", "COS") must match exactly, or "House of Fraser" would count as House.
    var exact = want.length <= 5;
    return getJSON(url).then(function (d) {
      return d.features.filter(function (f) {
        var p = f.properties, name = (p.name || "").toLowerCase();
        return SHOP_KINDS.indexOf(p.osm_value) > -1 && (name === want || (!exact && name.indexOf(want + " ") === 0));
      }).map(function (f) {
        var p = f.properties, s = { brand: brand, name: p.name, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], street: street(p), city: p.city || "" };
        s.km = km(origin, s); s.id = "osm-" + p.osm_type + p.osm_id;
        return s;
      });
    }).catch(function () { return null; });
  }
  function dedupe(stores) {
    var out = [];
    stores.sort(function (a, b) { return a.km - b.km; }).forEach(function (s) {
      if (!out.some(function (o) { return o.brand === s.brand && km(o, s) < 0.08; })) out.push(s);
    });
    return out;
  }

  // Which mall is this store in? Reverse lookup restricted to malls within 250 m.
  function mallFor(s) {
    var k = "mall:" + s.lat.toFixed(4) + "," + s.lng.toFixed(4), hit = cacheGet(k);
    if (hit !== null) return Promise.resolve(hit || null);
    return getJSON(PHOTON + "/reverse?lat=" + s.lat + "&lon=" + s.lng + "&osm_tag=shop:mall&radius=0.25&limit=1&lang=en").then(function (d) {
      var p = d.features[0] && d.features[0].properties;
      var name = p && p.name ? p.name : "";
      cacheSet(k, name);
      return name || null;
    }).catch(function () { return null; });
  }
  function withMalls(stores, limit) {
    var queue = stores.slice(0, limit), i = 0;
    function worker() {
      if (i >= queue.length) return Promise.resolve();
      var s = queue[i++];
      return mallFor(s).then(function (m) { s.mall = m; return worker(); });
    }
    return Promise.all([worker(), worker(), worker()]).then(function () { return stores; });
  }

  // Overpass: try each public server in turn (outside the Photon queue — it's a different service).
  function overpass(q, ms) {
    function attempt(i) {
      if (i >= OVERPASS.length) return Promise.reject(new Error("Overpass unavailable"));
      return fetchJSON(OVERPASS[i], { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" } }, ms)
        .catch(function () { return attempt(i + 1); });
    }
    return attempt(0);
  }
  function norm(s) { return (s || "").toLowerCase().replace(/[^a-z0-9&]/g, ""); }

  // Preferred: one request returns every chain store and every mall around the visitor;
  // a store belongs to a mall when it sits inside the mall's outline.
  function overpassStores(origin, brands, radius) {
    var kinds = "^(" + SHOP_KINDS.join("|") + ")$";
    var rx = "^(" + brands.map(function (b) { return b.replace(/ /g, " ?").replace(/&/g, " ?& ?"); }).join("|") + ")$";
    var r = Math.round(radius * 1000), at = "(around:" + r + "," + origin.lat + "," + origin.lng + ")";
    var q = '[out:json][timeout:25];(nwr["shop"~"' + kinds + '"]["brand"~"' + rx + '",i]' + at + ';nwr["shop"~"' + kinds + '"]["name"~"' + rx + '",i]' + at + ";);out tags center;" +
      'nwr["shop"="mall"](around:' + (r + 500) + "," + origin.lat + "," + origin.lng + ");out tags bb center;";
    var canon = {};
    brands.forEach(function (b) { canon[norm(b)] = b; });
    return overpass(q, 30000).then(function (d) {
      var malls = d.elements.filter(function (e) { return e.tags.shop === "mall" && e.tags.name; });
      var stores = d.elements.filter(function (e) { return e.tags.shop !== "mall"; }).map(function (e) {
        var t = e.tags, c = e.center || e;
        var brand = canon[norm(t.brand)] || canon[norm(t.name)];
        if (!brand) return null;
        var s = { brand: brand, name: t.name || brand, lat: c.lat, lng: c.lon, street: [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" "), city: t["addr:city"] || "" };
        s.km = km(origin, s); s.id = "osm-" + e.type + e.id;
        var pad = 0.0003, home = null;
        malls.forEach(function (m) {
          var b = m.bounds;
          if (b && s.lat >= b.minlat - pad && s.lat <= b.maxlat + pad && s.lng >= b.minlon - pad && s.lng <= b.maxlon + pad) {
            var area = (b.maxlat - b.minlat) * (b.maxlon - b.minlon);
            if (!home || area < home.area) home = { name: m.tags.name, area: area };
          }
        });
        s.mall = home ? home.name : null;
        return s;
      }).filter(Boolean);
      return dedupe(stores);
    });
  }

  // Fallback: one Photon search per brand, then a mall lookup for the nearest stores.
  function photonStores(origin, brands, radius, mallLookups) {
    var failed = 0;
    return Promise.all(brands.map(function (b) { return brandStores(origin, b, radius); })).then(function (lists) {
      lists = lists.map(function (l) { if (!l) failed++; return l || []; });
      if (failed === brands.length) throw new Error("Photon unavailable");
      var all = dedupe([].concat.apply([], lists)).filter(function (s) { return s.km <= radius * 1.2; });
      return withMalls(all, mallLookups);
    }).then(function (stores) { stores.partial = failed > 0; return stores; });
  }

  // ---------- the prebuilt store index (tools/build_store_index.py, refreshed weekly) ----------
  // Stores are split into 2°×2° tiles of plain JS (so they load even from file://). Only the tiles
  // around the visitor are fetched, which makes the answer instant.
  var BASE = "assets/data/stores/", tiles = {}, waiting = {};
  window.looksyStoreTile = function (key, rows) { tiles[key] = rows; if (waiting[key]) waiting[key](); };
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src; s.async = true; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  var indexReady = null;
  function storeIndex() {
    if (!indexReady) indexReady = window.LOOKSY_STORE_INDEX ? Promise.resolve(window.LOOKSY_STORE_INDEX)
      : loadScript(BASE + "index.js").then(function () { return window.LOOKSY_STORE_INDEX; });
    return indexReady;
  }
  function tile(key) {
    if (tiles[key]) return Promise.resolve(tiles[key]);
    return new Promise(function (resolve, reject) {
      waiting[key] = function () { resolve(tiles[key]); };
      loadScript(BASE + key + ".js").catch(reject);
    });
  }
  function indexedStores(origin, brands, radius) {
    return storeIndex().then(function (idx) {
      if (!idx || !idx.tiles) return null;
      var dLat = radius / 110.574, dLng = radius / (111.32 * Math.cos(origin.lat * Math.PI / 180)), keys = [];
      for (var la = Math.floor((origin.lat - dLat) / 2) * 2; la <= origin.lat + dLat; la += 2)
        for (var ln = Math.floor((origin.lng - dLng) / 2) * 2; ln <= origin.lng + dLng; ln += 2)
          if (idx.tiles[la + "_" + ln]) keys.push(la + "_" + ln);
      if (!keys.length) return null; // not covered yet: fall back to the live search
      return Promise.all(keys.map(tile)).then(function (lists) {
        var stores = [];
        lists.forEach(function (rows) {
          rows.forEach(function (r) {
            if (brands.indexOf(r[0]) === -1) return;
            var s = { brand: r[0], name: r[1], lat: r[2], lng: r[3], mall: r[4] || null, street: r[5] || "", city: r[6] || "", hours: r[7] || "" };
            s.km = km(origin, s);
            if (s.km <= radius) { s.id = "idx-" + r[2] + "," + r[3] + "-" + r[0]; stores.push(s); }
          });
        });
        stores = dedupe(stores);
        stores.source = "index";
        stores.generated = idx.generated;
        stores.covered = Object.keys(idx.brands || {});
        return stores;
      });
    }).catch(function () { return null; });
  }

  function findStores(origin, brands, opts) {
    opts = opts || {};
    var radius = opts.radius || 12;
    return indexedStores(origin, brands, radius).then(function (fromIndex) {
      if (!fromIndex || !fromIndex.length) return liveStores(origin, brands, opts);
      // Answer instantly from the index; brands it doesn't cover are looked up live in the background.
      var missing = brands.filter(function (b) { return fromIndex.covered.indexOf(b) === -1; });
      if (missing.length && opts.onMore) {
        liveStores(origin, missing, opts).then(function (more) { if (more && more.length) opts.onMore(more); }, function () {});
      }
      return fromIndex;
    });
  }
  function liveStores(origin, brands, opts) {
    var radius = opts.radius || 12;
    var key = "stores:" + origin.lat.toFixed(3) + "," + origin.lng.toFixed(3) + ":" + brands.join("|");
    var hit = cacheGet(key);
    if (hit) return Promise.resolve(hit.map(function (s) { s.km = km(origin, s); return s; }));
    return overpassStores(origin, brands, radius).catch(function () {
      return photonStores(origin, brands, radius, opts.mallLookups || 16);
    }).then(function (stores) {
      if (!stores.partial && stores.length) cacheSet(key, stores); // never cache a partial or empty answer
      return stores;
    });
  }

  // Independent boutiques: clothing shops that carry no chain brand tag.
  function findIndependents(origin) {
    var key = "indie:" + origin.lat.toFixed(3) + "," + origin.lng.toFixed(3), hit = cacheGet(key);
    if (hit) return Promise.resolve(hit.map(function (s) { s.km = km(origin, s); return s; }));
    var q = '[out:json][timeout:15];nwr["shop"~"^(clothes|boutique|fashion)$"]["name"][!"brand"][!"brand:wikidata"](around:4000,' +
      origin.lat + "," + origin.lng + ");out tags center 60;";
    return overpass(q, 18000).then(function (d) {
      var shops = d.elements.map(function (e) {
        var t = e.tags, c = e.center || e;
        var s = { brand: null, independent: true, name: t.name, lat: c.lat, lng: c.lon, street: [t["addr:street"], t["addr:housenumber"]].filter(Boolean).join(" "), site: t.website || t["contact:website"] || null };
        s.km = km(origin, s); s.id = "osm-" + e.type + e.id;
        return s;
      }).sort(function (a, b) { return a.km - b.km; }).slice(0, 12);
      cacheSet(key, shops);
      return shops;
    });
  }

  return { geocode: geocode, reverse: reverse, guessOrigin: guessOrigin, findStores: findStores, findIndependents: findIndependents, km: km };
})();
