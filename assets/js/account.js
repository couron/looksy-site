/*
 * looksy — accounts and progress sync (Firebase Authentication + Cloud Firestore).
 *
 * Off until assets/js/firebase-config.js holds a Firebase config; the site then keeps
 * progress in this browser only. When on, a signed-in visitor's wardrobe, taste profile
 * and preferences are stored in users/{uid} so they follow them to any device.
 * Location is never synced.
 */
window.LooksyAccount = (function () {
  var CFG = window.LOOKSY_FIREBASE;
  var SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  var PROVIDERS = {
    google: { label: "Google", make: function () { return new firebase.auth.GoogleAuthProvider(); } },
    apple: { label: "Apple", make: function () { return new firebase.auth.OAuthProvider("apple.com"); } },
    microsoft: { label: "Microsoft", make: function () { return new firebase.auth.OAuthProvider("microsoft.com"); } },
    yahoo: { label: "Yahoo", make: function () { return new firebase.auth.OAuthProvider("yahoo.com"); } }
  };
  var ready = null, user = null, db = null, listeners = [], pushTimer = null;

  function load(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = SDK + src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  function boot() {
    if (!CFG) return Promise.reject(new Error("not configured"));
    if (ready) return ready;
    ready = load("firebase-app-compat.js")
      .then(function () { return Promise.all([load("firebase-auth-compat.js"), load("firebase-firestore-compat.js")]); })
      .then(function () {
        firebase.initializeApp(CFG);
        db = firebase.firestore();
        firebase.auth().onAuthStateChanged(function (u) {
          user = u;
          if (!u) { emit(null, null); return; }
          db.collection("users").doc(u.uid).get().then(function (snap) {
            emit(u, snap.exists ? snap.data().progress : null);
          }, function () { emit(u, null); });
        });
      });
    return ready;
  }
  function emit(u, cloud) { listeners.forEach(function (fn) { fn(u && profile(u), cloud); }); }
  function profile(u) { return { uid: u.uid, name: u.displayName || u.email || "You", email: u.email, photo: u.photoURL }; }

  return {
    configured: Boolean(CFG),
    providers: function () {
      var wanted = (CFG && CFG.providers) || ["google", "apple", "microsoft", "yahoo"];
      return wanted.filter(function (p) { return PROVIDERS[p]; }).map(function (p) { return { id: p, label: PROVIDERS[p].label }; });
    },
    onChange: function (fn) { listeners.push(fn); if (CFG) boot().catch(function () {}); },
    signIn: function (id) {
      return boot().then(function () { return firebase.auth().signInWithPopup(PROVIDERS[id].make()); });
    },
    signOut: function () { return CFG ? boot().then(function () { return firebase.auth().signOut(); }) : Promise.resolve(); },
    user: function () { return user && profile(user); },
    // Debounced write of the visitor's progress to their own document.
    push: function (progress) {
      if (!user || !db) return;
      clearTimeout(pushTimer);
      pushTimer = setTimeout(function () {
        db.collection("users").doc(user.uid).set({ progress: progress, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true })
          .catch(function () { /* offline — Firestore retries */ });
      }, 1500);
    }
  };
})();
