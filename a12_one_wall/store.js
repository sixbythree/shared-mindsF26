// Where responses live. The shared wall is the Firestore collection `oneWallPosts`; if it can't be
// read (rules not deployed, offline, or `?local` in the URL), posts are kept in this browser instead.
window.OneWallStore = (() => {
  const COLLECTION = "oneWallPosts";
  const LOCAL_KEY = "one-wall-posts-v1";
  const forceLocal = new URLSearchParams(location.search).has("local");

  let mode = "connecting"; // "connecting" | "shared" | "local"
  let db = null;
  let localPosts = [];
  const listeners = [];

  const emit = (posts) => listeners.forEach((listener) => listener(posts, mode));

  function readLocal() {
    try {
      const list = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function writeLocal(list) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }

  function startLocal() {
    if (mode === "local") return;
    mode = "local";
    localPosts = readLocal();
    emit(localPosts);
    window.addEventListener("storage", (event) => {
      if (event.key !== LOCAL_KEY) return;
      localPosts = readLocal();
      emit(localPosts);
    });
  }

  function fromDoc(doc) {
    const data = doc.data({ serverTimestamps: "estimate" });
    return {
      id: doc.id,
      wall: String(data.wall || ""),
      text: String(data.text || ""),
      image: String(data.image || ""),
      audio: String(data.audio || ""),
      peaks: Array.isArray(data.peaks) ? data.peaks : [],
      x: Number(data.x) || 0.5,
      y: Number(data.y) || 0.5,
      createdAt: data.createdAt?.toMillis?.() ?? Date.now(),
    };
  }

  function start() {
    if (forceLocal || !window.firebase || !window.firebaseConfig) return startLocal();
    try {
      db = firebase.initializeApp(window.firebaseConfig).firestore();
    } catch (error) {
      console.warn("One Wall: Firebase unavailable, keeping posts in this browser.", error);
      return startLocal();
    }
    db.collection(COLLECTION)
      .orderBy("createdAt", "desc")
      .limit(500)
      .onSnapshot(
        (snapshot) => {
          mode = "shared";
          emit(snapshot.docs.map(fromDoc));
        },
        (error) => {
          console.warn("One Wall: the shared wall can't be read, keeping posts in this browser.", error);
          startLocal();
        },
      );
  }

  async function add(post) {
    if (mode === "shared") {
      const ref = await db.collection(COLLECTION).add({
        ...post,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      return ref.id;
    }
    const id = `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const next = [{ ...post, id, createdAt: Date.now() }, ...localPosts];
    if (!writeLocal(next)) throw new Error("This browser has no room left for more posts.");
    localPosts = next;
    emit(localPosts);
    return id;
  }

  return {
    start,
    add,
    onChange(listener) {
      listeners.push(listener);
    },
    get mode() {
      return mode;
    },
  };
})();
