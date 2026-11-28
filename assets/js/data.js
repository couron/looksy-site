/*
 * looksy — reference data.
 * The product catalogue itself is generated into catalog.js (see tools/build_catalog.py).
 */
window.LOOKSY_DATA = (function () {
  var C = window.LOOKSY_CATALOG;

  // Chains looksy searches for in the Boutiques map. Brands with catalogue pieces come first;
  // the rest are found as stores even though their pieces aren't in the catalogue yet.
  // The biggest names go first so they are looked up first.
  var storeBrands = ["Zara", "H&M"].concat(C.brands.map(function (b) { return b.name; }), [
    "Mango", "Bershka", "Pull&Bear", "Stradivarius", "Massimo Dutti", "Uniqlo", "Primark", "Lindex", "COS", "LC Waikiki"
  ]).filter(function (b, i, a) { return a.indexOf(b) === i; });

  var styles = ["minimal", "classic", "street", "romantic", "boho", "sporty", "edgy"];

  var families = [
    { id: "black", label: "Noir" },
    { id: "light", label: "Whites & creams" },
    { id: "earth", label: "Earth & caramel" },
    { id: "grey", label: "Greys" },
    { id: "blue", label: "Blues & denim" },
    { id: "green", label: "Greens" },
    { id: "rose", label: "Rose, plum & burgundy" }
  ];

  var muses = [
    { id: "paris", label: "Parisian autumn", palette: ["#5A3A2A", "#151515", "#EDE6D8"], styles: ["classic", "minimal"], text: "tailored blazer, dark denim, effortless left-bank chic" },
    { id: "downtown", label: "90s downtown", palette: ["#151515", "#3C4F6E", "#5A5A5A"], styles: ["street", "edgy"], text: "black bomber, baggy denim, a cap and trainers" },
    { id: "soft", label: "Soft romance", palette: ["#9CC3E6", "#5A2A33", "#EDE6D8"], styles: ["romantic"], text: "a light dress, a cardigan, something with a bow" },
    { id: "office", label: "Quiet office", palette: ["#151515", "#D9CDB8", "#2A3550"], styles: ["classic", "minimal"], text: "crisp shirt, blazer, straight jeans" },
    { id: "weekend", label: "Easy weekend", palette: ["#8A9A7E", "#7FA3C8", "#EDE6D8"], styles: ["street", "minimal", "sporty"], text: "relaxed tee, light jeans, trainers" }
  ];

  // Pieces the brand no longer sells online drop out until the daily sync sees them back in stock.
  var items = C.items.filter(function (i) { return i.available !== false; });

  return {
    items: items, brands: C.brands, updated: C.updated, pricesChecked: C.pricesChecked, brandInfo: C.brandInfo || {},
    storeBrands: storeBrands, styles: styles, families: families, muses: muses,
    sizes: { letter: ["XS", "S", "M", "L", "XL", "XXL"], eu: ["36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46"] }
  };
})();
