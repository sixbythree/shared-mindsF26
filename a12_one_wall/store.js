// Where responses live. The shared wall is Firestore (`oneWallPosts` with `comments` under each post,
// and `oneWallWalls` for share counts). If it can't be read (rules not deployed, offline, or `?local`
// in the URL), everything is kept in this browser instead, with the same behaviour.
window.OneWallStore = (() => {
  const POSTS = "oneWallPosts";
  const WALLS = "oneWallWalls";
  // Who wrote each post, kept apart from the post so the wall stays anonymous; only the author can read it.
  const OWNERS = "oneWallOwners";
  const KEYS = { posts: "one-wall-posts-v1", comments: "one-wall-comments-v1", walls: "one-wall-walls-v1" };
  const forceLocal = new URLSearchParams(location.search).has("local");

  let mode = "connecting"; // "connecting" | "shared" | "local"
  let db = null;
  let auth = null;
  let user = null;
  let posts = [];
  let walls = {}; // wall id → { shares }
  const listeners = { posts: [], walls: [], user: [] };
  const localCommentListeners = new Map(); // post id → callback

  const emit = (kind) => listeners[kind].forEach((listener) => listener(kind === "posts" ? posts : walls, mode));

  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function normalize(data, id) {
    return {
      id,
      wall: String(data.wall || ""),
      text: String(data.text || ""),
      image: String(data.image || ""),
      gif: String(data.gif || ""),
      audio: String(data.audio || ""),
      peaks: Array.isArray(data.peaks) ? data.peaks : [],
      x: Number.isFinite(+data.x) ? +data.x : 0.5,
      y: Number.isFinite(+data.y) ? +data.y : 0.5,
      likes: Math.max(0, Number(data.likes) || 0),
      commentCount: Math.max(0, Number(data.commentCount) || 0),
      createdAt: typeof data.createdAt === "number" ? data.createdAt : data.createdAt?.toMillis?.() ?? Date.now(),
    };
  }

  // ---------- this browser only ----------

  function startLocal() {
    if (mode === "local") return;
    mode = "local";
    posts = read(KEYS.posts, []).map((post) => normalize(post, post.id));
    walls = read(KEYS.walls, {});
    emit("posts");
    emit("walls");
    window.addEventListener("storage", (event) => {
      if (event.key === KEYS.posts) {
        posts = read(KEYS.posts, []).map((post) => normalize(post, post.id));
        emit("posts");
      } else if (event.key === KEYS.walls) {
        walls = read(KEYS.walls, {});
        emit("walls");
      }
    });
  }

  function saveLocalPosts(next) {
    if (!write(KEYS.posts, next)) throw new Error("This browser has no room left for more posts.");
    posts = next;
    emit("posts");
  }

  const localId = () => `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // ---------- start ----------

  function start() {
    if (forceLocal || !window.firebase || !window.firebaseConfig) return startLocal();
    try {
      const app = firebase.initializeApp(window.firebaseConfig);
      db = app.firestore();
      // Posting to the shared wall needs a sign-in (Google, like the other assignments).
      // If sign-in can't start here, the wall still shows; only posting is held back.
      if (firebase.auth) {
        try {
          auth = app.auth();
          auth.onAuthStateChanged((next) => {
            user = next;
            listeners.user.forEach((listener) => listener(user));
          });
        } catch (error) {
          console.warn("One Wall: sign-in unavailable here.", error);
          auth = null;
        }
      }
    } catch (error) {
      console.warn("One Wall: Firebase unavailable, keeping posts in this browser.", error);
      return startLocal();
    }
    db.collection(POSTS)
      .orderBy("createdAt", "desc")
      .limit(500)
      .onSnapshot(
        (snapshot) => {
          mode = "shared";
          posts = snapshot.docs.map((doc) => normalize(doc.data({ serverTimestamps: "estimate" }), doc.id));
          emit("posts");
        },
        (error) => {
          console.warn("One Wall: the shared wall can't be read, keeping posts in this browser.", error);
          startLocal();
        },
      );
    db.collection(WALLS).onSnapshot(
      (snapshot) => {
        walls = Object.fromEntries(snapshot.docs.map((doc) => [doc.id, { shares: Number(doc.data().shares) || 0 }]));
        emit("walls");
      },
      () => {},
    );
  }

  // ---------- actions ----------

  async function add(post) {
    if (mode === "shared") {
      if (!auth?.currentUser) throw new Error("Sign in to post on the wall.");
      const now = firebase.firestore.FieldValue.serverTimestamp();
      const ref = db.collection(POSTS).doc();
      const batch = db.batch();
      batch.set(ref, { ...post, likes: 0, commentCount: 0, createdAt: now });
      batch.set(db.collection(OWNERS).doc(ref.id), { uid: auth.currentUser.uid, createdAt: now });
      await batch.commit();
      return ref.id;
    }
    const id = localId();
    saveLocalPosts([normalize({ ...post, createdAt: Date.now() }, id), ...posts]);
    return id;
  }

  async function like(id, delta) {
    if (mode === "shared") {
      await db.collection(POSTS).doc(id).update({ likes: firebase.firestore.FieldValue.increment(delta) });
      return;
    }
    saveLocalPosts(posts.map((post) => (post.id === id ? { ...post, likes: Math.max(0, post.likes + delta) } : post)));
  }

  async function comment(id, text) {
    if (mode === "shared") {
      const postRef = db.collection(POSTS).doc(id);
      const batch = db.batch();
      batch.set(postRef.collection("comments").doc(), { text, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      batch.update(postRef, { commentCount: firebase.firestore.FieldValue.increment(1) });
      await batch.commit();
      return;
    }
    const all = read(KEYS.comments, {});
    all[id] = [...(all[id] || []), { id: localId(), text, createdAt: Date.now() }];
    if (!write(KEYS.comments, all)) throw new Error("This browser has no room left for more comments.");
    saveLocalPosts(posts.map((post) => (post.id === id ? { ...post, commentCount: post.commentCount + 1 } : post)));
    localCommentListeners.get(id)?.(all[id]);
  }

  // Calls back with the post's comments (oldest first) now and whenever they change; returns a stop function.
  function listenComments(id, callback) {
    if (mode === "shared") {
      return db
        .collection(POSTS)
        .doc(id)
        .collection("comments")
        .orderBy("createdAt")
        .limit(200)
        .onSnapshot(
          (snapshot) =>
            callback(
              snapshot.docs.map((doc) => {
                const data = doc.data({ serverTimestamps: "estimate" });
                return { id: doc.id, text: String(data.text || ""), createdAt: data.createdAt?.toMillis?.() ?? Date.now() };
              }),
            ),
          () => callback([]),
        );
    }
    localCommentListeners.set(id, callback);
    callback(read(KEYS.comments, {})[id] || []);
    return () => localCommentListeners.delete(id);
  }

  async function share(wallId) {
    if (mode === "shared") {
      await db.collection(WALLS).doc(wallId).set({ shares: firebase.firestore.FieldValue.increment(1) }, { merge: true });
      return;
    }
    walls = { ...walls, [wallId]: { shares: (walls[wallId]?.shares || 0) + 1 } };
    write(KEYS.walls, walls);
    emit("walls");
  }

  return {
    start,
    add,
    like,
    comment,
    listenComments,
    share,
    onPosts(listener) {
      listeners.posts.push(listener);
    },
    onWalls(listener) {
      listeners.walls.push(listener);
    },
    onUser(listener) {
      listeners.user.push(listener);
    },
    get canSignIn() {
      return Boolean(auth);
    },
    get user() {
      return user;
    },
    // On the shared wall, posting waits for a sign-in.
    get needsSignIn() {
      return mode === "shared" && Boolean(auth) && !auth.currentUser;
    },
    signIn() {
      return auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    },
    signOut() {
      return auth.signOut();
    },
    get mode() {
      return mode;
    },
  };
})();
