(() => {
  const WALLS = window.ONE_WALL_PROMPTS;
  const Store = window.OneWallStore;
  const Media = window.OneWallMedia;

  const REPLICATE_PROXY_URL = "https://itp-ima-replicate-proxy.web.app/api/create_n_get";
  const EMBEDDING_MODEL = "beautyyuyanli/multilingual-e5-large:a06276a89f1a902d5fc225a9ca32b6e8e6292b7f3b136518878da97c458e2bad";
  const LIKED_KEY = "one-wall-liked";
  const HOT_WINDOW_MS = 24 * 60 * 60 * 1000;
  // The wall has no edges. Positions are measured in screens: (0, 0)–(1, 1) is the first screen, the one
  // you land on, and the wall carries on past it in every direction (x = 1.5 is half a screen to the right).
  // A "screen" is the viewer's own window (no smaller than 1024 × 700), so posts keep their place on it.
  const MIN_ZOOM = 0.12;
  const MAX_ZOOM = 2.5;
  const POSITION_LIMIT = 1000; // screens; matches firestore.rules
  const screenSize = () => ({ w: Math.max(window.innerWidth, 1024), h: Math.max(window.innerHeight, 700) });
  const DRAG_THRESHOLD = 6; // px a press can move and still count as a click
  const NOTE_GAP = 14; // wall px kept between a new note and its neighbours when finding open space

  const ICONS = {
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19.5s-7-4.3-7-9.4A3.9 3.9 0 0 1 12 7.6a3.9 3.9 0 0 1 7 2.5c0 5.1-7 9.4-7 9.4z"/></svg>',
    comment: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14v10H10l-4 3v-3H5z"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 13v7h14v-7"/></svg>',
  };

  const $ = (selector) => document.querySelector(selector);
  const params = new URLSearchParams(location.search);

  const state = {
    posts: [],
    walls: {},
    wallId: null,
    arranged: false, // by meaning
    vectors: new Map(), // post id → embedding
    meaning: new Map(), // post id → [x, y]
    layout: new Map(), // post id → [x, y] where it's shown, after moving it off any post it would overlap
    view: { s: 1, tx: 0, ty: 0 }, // wall zoom and where its top-left corner sits on screen
    pointer: null, // last mouse position over the wall, for type-to-post
    fresh: null, // id of the post just added, to light it up
    composer: null, // { x, y } normalized spot on the wall
    draft: emptyDraft(),
    recording: null,
    sending: false,
    viewing: null, // post id open in the viewer
    stopComments: null,
  };

  function emptyDraft() {
    return { image: "", gif: "", audio: "", peaks: [], seconds: 0 };
  }

  // ---------- helpers ----------

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function iconButton(className, icon, label) {
    const button = element("button", className);
    button.type = "button";
    button.innerHTML = ICONS[icon];
    button.setAttribute("aria-label", label);
    return button;
  }

  function hash(text) {
    let value = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      value ^= text.charCodeAt(i);
      value = Math.imul(value, 16777619);
    }
    return value >>> 0;
  }

  function seeded(seed) {
    let value = seed || 1;
    return () => {
      value = (value + 0x6d2b79f5) | 0;
      let t = Math.imul(value ^ (value >>> 15), 1 | value);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function readSet(key) {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) || "[]"));
    } catch {
      return new Set();
    }
  }

  function writeSet(key, set) {
    try {
      localStorage.setItem(key, JSON.stringify([...set].slice(-1000)));
    } catch {
      // not essential
    }
  }

  // 1300 → "1.3k", 1100000 → "1.1M", like the mockups.
  function compact(value) {
    if (value < 1000) return String(value);
    const [divisor, suffix] = value < 1e6 ? [1e3, "k"] : [1e6, "M"];
    const scaled = value / divisor;
    return `${scaled < 10 ? Math.round(scaled * 10) / 10 : Math.round(scaled)}${suffix}`;
  }

  function timeAgo(ms) {
    const seconds = Math.max(0, (Date.now() - ms) / 1000);
    if (seconds < 60) return "just now";
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} hr ago`;
    const days = Math.round(hours / 24);
    if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
    return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  const wallById = (id) => WALLS.find((wall) => wall.id === id);
  const postsFor = (id) => state.posts.filter((post) => post.wall === id);
  const postById = (id) => state.posts.find((post) => post.id === id);

  // ---------- drawn audio ----------

  function squigglePath(seed, width, height, bumps = 6) {
    const random = seeded(seed);
    const mid = height / 2;
    let path = `M1 ${mid}`;
    let x = 1;
    const step = (width - 2) / bumps;
    for (let i = 0; i < bumps; i += 1) {
      const direction = i % 2 === 0 ? -1 : 1;
      x += step;
      path += ` Q${(x - step / 2).toFixed(1)} ${(mid + direction * (0.5 + random() * 0.5) * (mid - 1) * 2).toFixed(1)} ${x.toFixed(1)} ${mid}`;
    }
    return path;
  }

  // The recording's own shape: loud moments swing wide, quiet ones stay near the line.
  function wavePath(peaks, width, height) {
    if (!peaks?.length) return squigglePath(7, width, height);
    const mid = height / 2;
    const step = (width - 2) / Math.max(1, peaks.length - 1);
    const points = peaks.map((peak, i) => [1 + i * step, mid + (i % 2 ? 1 : -1) * (peak / 100) * (mid - 1.5)]);
    let path = `M${points[0][0].toFixed(1)} ${mid.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i += 1) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[i + 1];
      path += ` Q${x0.toFixed(1)} ${y0.toFixed(1)} ${((x0 + x1) / 2).toFixed(1)} ${((y0 + y1) / 2).toFixed(1)}`;
    }
    const last = points[points.length - 1];
    return `${path} L${last[0].toFixed(1)} ${mid.toFixed(1)}`;
  }

  function svgPath(path, width, height, className) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("aria-hidden", "true");
    if (className) svg.setAttribute("class", className);
    const line = document.createElementNS(ns, "path");
    line.setAttribute("d", path);
    svg.append(line);
    return svg;
  }

  // ---------- home ----------

  // The wall with the most posts in the last day gets the flame.
  function hotWallId() {
    const since = Date.now() - HOT_WINDOW_MS;
    let best = null;
    let bestCount = 1;
    WALLS.forEach((wall) => {
      const recent = postsFor(wall.id).filter((post) => post.createdAt >= since).length;
      if (recent > bestCount) {
        best = wall.id;
        bestCount = recent;
      }
    });
    return best;
  }

  function renderHome() {
    const list = $("#walls");
    list.replaceChildren();
    const hot = hotWallId();
    WALLS.forEach((wall) => {
      // The card is a link to the wall; the share button sits on top of it (a button can't go inside a link).
      const card = element("div", "wall-card");
      const face = element("a", "card-face");
      face.href = `#wall/${encodeURIComponent(wall.id)}`;
      face.append(element("span", null, wall.prompt));

      const share = iconButton("icon-button card-share", "share", `Share “${wall.prompt}”`);
      const shareStatus = element("span", "card-share-status");
      shareStatus.setAttribute("role", "status");
      share.addEventListener("click", () => shareWall(wall.id, (text) => flash(shareStatus, text)));

      const shares = state.walls[wall.id]?.shares || 0;
      const posts = postsFor(wall.id).length;
      const stats = element("p", "card-stats");
      stats.append(
        element("span", null, `${wall.id === hot ? "🔥" : ""}${compact(shares)} Shares`),
        element("span", null, `${compact(posts)} Posts`),
      );
      card.append(face, share, shareStatus, stats);
      list.append(card);
    });
  }

  // ---------- the wall ----------

  // Short answers at full size; long ones shrink so a passage still fits in a small block.
  function textSize(length) {
    if (length <= 60) return 13;
    return Math.max(7.5, 13 - Math.log2(length / 60) * 1.35);
  }

  function buildNote(post) {
    const note = element("div", "note");
    note.dataset.id = post.id;
    const random = seeded(hash(post.id));
    const tilt = post.text.length > 120 ? 2 + random() * 3 : random() * 2;
    note.style.setProperty("--r", `${((random() < 0.5 ? -1 : 1) * tilt).toFixed(2)}deg`);

    const body = element("button", "note-body");
    body.type = "button";
    const label = [];
    const picture = post.gif || post.image;
    if (picture) {
      const image = element("img", "note-picture");
      image.src = picture;
      image.alt = "";
      image.addEventListener("load", queueRelayout);
      body.append(image);
      label.push(post.gif ? "a GIF" : "a picture");
    }
    if (post.text) {
      const text = element("span", "note-text", post.text);
      text.style.setProperty("--size", `${textSize(post.text.length).toFixed(1)}px`);
      body.append(text);
      label.push(`“${post.text.slice(0, 80)}”`);
    }
    if (post.audio) {
      body.append(svgPath(wavePath(post.peaks, 120, 30), 120, 30, "note-wave"));
      label.push("a voice note");
    }
    body.setAttribute("aria-label", `Open: ${label.join(", ")}`);
    body.addEventListener("click", () => openViewer(post.id));

    const actions = element("div", "note-actions");
    const like = iconButton("action like", "heart", "Like");
    like.addEventListener("click", () => toggleLike(post.id));
    const comment = iconButton("action comment", "comment", "Comment");
    comment.addEventListener("click", () => openViewer(post.id, { focusComment: true }));
    actions.append(like, comment);

    note.append(body, actions);
    return note;
  }

  function updateNoteActions(note, post, liked) {
    const like = note.querySelector(".like");
    like.classList.toggle("liked", liked.has(post.id));
    like.setAttribute("aria-pressed", String(liked.has(post.id)));
    setCount(like, post.likes);
    setCount(note.querySelector(".comment"), post.commentCount);
  }

  function setCount(button, count) {
    let label = button.querySelector(".count");
    if (!count) return label?.remove();
    if (!label) {
      label = element("span", "count");
      button.append(label);
    }
    label.textContent = compact(count);
  }

  // Where a post was put (or where Arrange by meaning puts it), before overlaps are resolved.
  function basePosition(post) {
    if (state.arranged) {
      const spot = state.meaning.get(post.id);
      if (spot) return spot;
    }
    return [post.x, post.y];
  }

  // No two posts overlap. Oldest first, each post keeps its spot if it's free; otherwise it goes to
  // the nearest open space. Same posts and sizes always give the same layout, so nothing jumps around.
  function layoutWall() {
    const screen = screenSize();
    const nodes = new Map([...$("#notes").children].map((node) => [node.dataset.id, node]));
    const placed = [];
    state.layout = new Map();
    const ordered = [...postsFor(state.wallId)].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    for (const post of ordered) {
      const node = nodes.get(post.id);
      if (!node) continue;
      const [x, y] = basePosition(post);
      const size = { w: node.offsetWidth, h: node.offsetHeight };
      const spot = nearestFree(x * screen.w, y * screen.h, size, placed);
      placed.push({ ...spot, ...size });
      state.layout.set(post.id, [spot.cx / screen.w, spot.cy / screen.h]);
    }
  }

  function placeNote(note, post) {
    const [x, y] = state.layout.get(post.id) || basePosition(post);
    const dim = state.arranged && !state.meaning.get(post.id);
    const screen = screenSize();
    note.style.left = `${(x * screen.w).toFixed(1)}px`;
    note.style.top = `${(y * screen.h).toFixed(1)}px`;
    note.classList.toggle("dim", dim);
  }

  // A picture's height is only known once it loads, so lay the wall out again then.
  let relayoutQueued = false;
  function queueRelayout() {
    if (relayoutQueued) return;
    relayoutQueued = true;
    requestAnimationFrame(() => {
      relayoutQueued = false;
      renderWall();
    });
  }

  function renderWall() {
    const wall = wallById(state.wallId);
    if (!wall) return;
    $("#prompt").textContent = wall.prompt;
    const posts = postsFor(wall.id);
    $("#hint").hidden = posts.length > 0 || Boolean(state.composer);

    const container = $("#notes");
    const existing = new Map([...container.children].map((node) => [node.dataset.id, node]));
    const notes = [];
    [...posts].reverse().forEach((post) => {
      let note = existing.get(post.id);
      if (!note) {
        note = buildNote(post);
        container.append(note);
        requestAnimationFrame(() => requestAnimationFrame(() => note.classList.add("in")));
      }
      existing.delete(post.id);
      notes.push([note, post]);
    });
    existing.forEach((node) => node.remove());
    layoutWall();

    const liked = readSet(LIKED_KEY);
    notes.forEach(([note, post]) => {
      placeNote(note, post);
      updateNoteActions(note, post, liked);
      if (post.id === state.fresh) {
        state.fresh = null;
        note.classList.remove("fresh");
        void note.offsetWidth; // restart the animation
        note.classList.add("fresh");
        setTimeout(() => note.classList.remove("fresh"), 2200);
      }
    });
  }

  // ---------- likes ----------

  async function toggleLike(id) {
    const liked = readSet(LIKED_KEY);
    const wasLiked = liked.has(id);
    if (wasLiked) liked.delete(id);
    else liked.add(id);
    writeSet(LIKED_KEY, liked);
    renderWall();
    if (state.viewing === id) renderViewerActions();
    try {
      await Store.like(id, wasLiked ? -1 : 1);
    } catch (error) {
      console.warn(error);
      // Put it back the way it was.
      if (wasLiked) liked.add(id);
      else liked.delete(id);
      writeSet(LIKED_KEY, liked);
      renderWall();
      if (state.viewing === id) renderViewerActions();
    }
  }

  // ---------- by meaning (embeddings) ----------

  async function getEmbeddings(texts) {
    const response = await fetch(REPLICATE_PROXY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: EMBEDDING_MODEL, input: { texts: JSON.stringify(texts) } }),
    });
    const prediction = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(prediction?.output) || prediction.output.length !== texts.length) {
      throw new Error("The wall couldn't be read just now. Try again.");
    }
    return prediction.output;
  }

  // The two directions along which the responses differ most (principal components).
  function projectTo2D(vectors) {
    const count = vectors.length;
    const size = vectors[0].length;
    const mean = new Array(size).fill(0);
    vectors.forEach((vector) => vector.forEach((value, i) => (mean[i] += value / count)));
    const rows = vectors.map((vector) => vector.map((value, i) => value - mean[i]));

    const component = (avoid) => {
      const random = seeded(42 + (avoid ? 1 : 0));
      let direction = Array.from({ length: size }, () => random() - 0.5);
      for (let step = 0; step < 80; step += 1) {
        const scores = rows.map((row) => row.reduce((sum, value, i) => sum + value * direction[i], 0));
        const next = new Array(size).fill(0);
        rows.forEach((row, r) => row.forEach((value, i) => (next[i] += value * scores[r])));
        if (avoid) {
          const overlap = next.reduce((sum, value, i) => sum + value * avoid[i], 0);
          for (let i = 0; i < size; i += 1) next[i] -= overlap * avoid[i];
        }
        const length = Math.hypot(...next) || 1;
        direction = next.map((value) => value / length);
      }
      return direction;
    };

    const first = component(null);
    const second = component(first);
    return rows.map((row) => [
      row.reduce((sum, value, i) => sum + value * first[i], 0),
      row.reduce((sum, value, i) => sum + value * second[i], 0),
    ]);
  }

  function fitTo(points, [xMin, xMax], [yMin, yMax]) {
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    const scale = (value, low, high, outLow, outHigh) =>
      high - low < 1e-9 ? (outLow + outHigh) / 2 : outLow + ((value - low) / (high - low)) * (outHigh - outLow);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return points.map(([x, y]) => [scale(x, x0, x1, xMin, xMax), scale(y, y0, y1, yMin, yMax)]);
  }

  let meaningRun = 0;
  async function arrangeByMeaning() {
    const run = (meaningRun += 1);
    const written = postsFor(state.wallId).filter((post) => post.text.trim());
    if (written.length < 3) {
      setArrangeStatus("Needs three written answers first.");
      showMeaningNote("Arrange by meaning needs at least three written answers.", "info");
      state.meaning = new Map();
      renderWall();
      return;
    }
    const missing = written.filter((post) => !state.vectors.has(post.id));
    try {
      if (missing.length) {
        setArrangeStatus("Reading the wall…");
        showMeaningNote("Arranging by meaning…", "loading");
        for (let i = 0; i < missing.length; i += 40) {
          const batch = missing.slice(i, i + 40);
          const vectors = await getEmbeddings(batch.map((post) => `passage: ${post.text}`));
          batch.forEach((post, j) => state.vectors.set(post.id, vectors[j]));
        }
      }
      if (run !== meaningRun || !state.arranged) return;
      const spots = fitTo(projectTo2D(written.map((post) => state.vectors.get(post.id))), [0.14, 0.86], [0.22, 0.84]);
      state.meaning = new Map(written.map((post, i) => [post.id, spots[i]]));
      setArrangeStatus("Close together = close in meaning");
      showMeaningNote("Answers that mean similar things now sit together. Posts without words stay faded.", "done");
      renderWall();
    } catch (error) {
      if (run === meaningRun) {
        setArrangeStatus(error.message);
        showMeaningNote(error.message, "error");
      }
    }
  }

  // Under the prompt: what Arrange by meaning is doing. While it reads, a small spinning ring;
  // when it's done, a line says what changed, then fades away.
  let meaningNoteTimer = null;
  function showMeaningNote(text, kind) {
    const note = $("#meaningNote");
    clearTimeout(meaningNoteTimer);
    if (!text) {
      note.hidden = true;
      return;
    }
    note.hidden = false;
    note.className = `meaning-note ${kind}`;
    note.textContent = text;
    if (kind !== "loading") meaningNoteTimer = setTimeout(() => (note.hidden = true), kind === "error" ? 6000 : 4500);
  }

  function setArrangeStatus(text) {
    $("#arrangeStatus").textContent = text;
  }

  function setArranged(on) {
    state.arranged = on;
    const button = $("#arrange");
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "Back to where they were put" : "Arrange by meaning";
    if (on) {
      closeComposer();
      resetView(true); // the meaning layout is drawn on the first screen
      arrangeByMeaning();
    } else {
      meaningRun += 1;
      setArrangeStatus("");
      showMeaningNote("");
      renderWall();
    }
  }

  // ---------- composer: appears where you click ----------

  function screenToWall(clientX, clientY) {
    const { s, tx, ty } = state.view;
    const screen = screenSize();
    return { x: (clientX - tx) / (screen.w * s), y: (clientY - ty) / (screen.h * s) };
  }

  function isInView(x, y) {
    const { s, tx, ty } = state.view;
    const screen = screenSize();
    const sx = tx + x * screen.w * s;
    const sy = ty + y * screen.h * s;
    return sx > 60 && sx < window.innerWidth - 60 && sy > 90 && sy < window.innerHeight - 90;
  }

  // Glide the wall so (x, y) is in the middle of the screen, at normal size if we were zoomed far out.
  function focusOn(x, y) {
    const s = Math.max(state.view.s, initialScale() * 0.75);
    const screen = screenSize();
    setView(s, window.innerWidth / 2 - x * screen.w * s, window.innerHeight / 2 - y * screen.h * s, true);
  }

  // The nearest point to (ox, oy) (wall px) where a box of `size`, centered there, clears every box
  // in `boxes` ({ cx, cy, w, h }) by NOTE_GAP: the point itself if it's free, otherwise rings spiralling out.
  function nearestFree(ox, oy, size, boxes) {
    const fits = (cx, cy) =>
      boxes.every(
        (box) => Math.abs(box.cx - cx) >= (box.w + size.w) / 2 + NOTE_GAP || Math.abs(box.cy - cy) >= (box.h + size.h) / 2 + NOTE_GAP,
      );
    if (fits(ox, oy)) return { cx: ox, cy: oy };
    for (let radius = 12; radius < 6000; radius += 12) {
      const steps = Math.ceil((2 * Math.PI * radius) / 12);
      for (let i = 0; i < steps; i += 1) {
        const angle = (i / steps) * 2 * Math.PI;
        const cx = ox + radius * Math.cos(angle);
        const cy = oy + radius * Math.sin(angle);
        if (fits(cx, cy)) return { cx, cy };
      }
    }
    return { cx: ox, cy: oy };
  }

  // The nearest spot to (x, y) (screens) where a note of `size` (wall px) doesn't overlap any post
  // where it's shown on the wall.
  function findOpenSpot(x, y, size = { w: 220, h: 60 }) {
    const screen = screenSize();
    const boxes = [...$("#notes").children]
      .map((node) => {
        const post = postById(node.dataset.id);
        if (!post) return null;
        const [px, py] = state.layout.get(post.id) || basePosition(post);
        return { cx: px * screen.w, cy: py * screen.h, w: node.offsetWidth, h: node.offsetHeight };
      })
      .filter(Boolean);
    const spot = nearestFree(x * screen.w, y * screen.h, size, boxes);
    return { x: spot.cx / screen.w, y: spot.cy / screen.h };
  }

  // How big a post will be on the wall: build it out of sight, wait for its picture, measure it.
  async function measurePost(post) {
    // Its own hidden layer, so the wall redrawing meanwhile can't take it away.
    let layer = document.getElementById("measure");
    if (!layer) {
      layer = element("div", "notes");
      layer.id = "measure";
      layer.style.visibility = "hidden";
      layer.setAttribute("aria-hidden", "true");
      document.body.append(layer);
    }
    const probe = buildNote({ id: "measuring", ...post });
    layer.append(probe);
    const image = probe.querySelector("img");
    if (image && !image.complete) {
      await new Promise((resolve) => {
        image.addEventListener("load", resolve, { once: true });
        image.addEventListener("error", resolve, { once: true });
        setTimeout(resolve, 4000);
      });
    }
    const size = { w: probe.offsetWidth, h: probe.offsetHeight };
    probe.remove();
    return size;
  }

  // A second click on the spot the composer belongs to (within a few px) puts it away.
  function clickedComposerSpot(clientX, clientY) {
    if (!state.composer) return false;
    const { s, tx, ty } = state.view;
    const screen = screenSize();
    const pointX = tx + state.composer.x * screen.w * s;
    const pointY = ty + state.composer.y * screen.h * s;
    return Math.hypot(clientX - pointX, clientY - pointY) < 24;
  }

  // Click: the composer opens exactly where you clicked.
  function openComposerAt(clientX, clientY) {
    const { x, y } = screenToWall(clientX, clientY);
    openComposerAtSpot(x, y);
  }

  function openComposerAtSpot(x, y) {
    state.composer = { x: clamp(x, -POSITION_LIMIT, POSITION_LIMIT), y: clamp(y, -POSITION_LIMIT, POSITION_LIMIT) };
    $("#composer").hidden = false;
    $("#hint").hidden = true;
    if (!isInView(state.composer.x, state.composer.y)) focusOn(state.composer.x, state.composer.y);
    positionComposer();
    if (Store.needsSignIn) setComposerStatus("Posting asks you to sign in with Google.");
    $("#text").focus({ preventScroll: true });
    const composer = $("#composer");
    composer.classList.remove("opening");
    void composer.offsetWidth; // restart the pulse
    composer.classList.add("opening");
    setTimeout(() => composer.classList.remove("opening"), 1000);
  }

  // Typing with no composer open: open it under the mouse (or the middle of the screen),
  // at the nearest open space, and keep the letter that was typed.
  function startTyping(key) {
    if (!state.composer) {
      const from = state.pointer || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      const spot = screenToWall(from.x, from.y);
      const open = findOpenSpot(spot.x, spot.y);
      openComposerAtSpot(open.x, open.y);
    }
    const text = $("#text");
    text.focus({ preventScroll: true });
    text.setRangeText(key, text.selectionStart, text.selectionEnd, "end");
    autosize();
  }

  // The text field sits centered under its spot on the wall, a little below it, kept on screen.
  // Called again whenever the wall zooms or moves, so the composer stays with its spot.
  function positionComposer() {
    if (!state.composer) return;
    const composer = $("#composer");
    const { s, tx, ty } = state.view;
    const screen = screenSize();
    const pointX = tx + state.composer.x * screen.w * s;
    const pointY = ty + state.composer.y * screen.h * s;
    const width = composer.offsetWidth;
    const fieldOffset = $(".field-column").offsetLeft + $(".field-column").offsetWidth / 2;
    const left = Math.max(16, Math.min(pointX - fieldOffset, window.innerWidth - width - 16));
    let top = pointY + 40;
    if (top + 120 > window.innerHeight) top = pointY - 100;
    top = Math.max(16, Math.min(top, window.innerHeight - 60));
    composer.style.left = `${left}px`;
    composer.style.top = `${top}px`;
  }

  // ---------- zoom and move ----------

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  // Normal size on a desktop window; scaled down on a small one so the first screen still fits.
  const initialScale = () => Math.min(window.innerWidth / screenSize().w, window.innerHeight / screenSize().h);
  const minScale = () => MIN_ZOOM;

  // The first screen, filling the window.
  function initialView() {
    const s = initialScale();
    const screen = screenSize();
    return { s, tx: (window.innerWidth - screen.w * s) / 2, ty: (window.innerHeight - screen.h * s) / 2 };
  }

  // No edges to stop at: only the zoom is limited.
  function clampView(s, tx, ty) {
    return { s: clamp(s, MIN_ZOOM, MAX_ZOOM), tx, ty };
  }

  let animateTimer = 0;
  function setView(s, tx, ty, animate = false) {
    const next = clampView(s, tx, ty);
    // Zooming against a limit shouldn't slide the wall.
    if (next.s !== s) return;
    state.view = next;
    const world = $("#notes");
    clearTimeout(animateTimer);
    world.classList.toggle("animate", animate);
    if (animate) animateTimer = setTimeout(() => world.classList.remove("animate"), 600);
    world.style.transform = `translate(${next.tx.toFixed(1)}px, ${next.ty.toFixed(1)}px) scale(${next.s.toFixed(4)})`;
    const home = initialView();
    $("#resetView").hidden =
      Math.abs(next.s - home.s) < 0.01 && Math.abs(next.tx - home.tx) < 2 && Math.abs(next.ty - home.ty) < 2;
    positionComposer();
  }

  function resetView(animate = false) {
    const home = initialView();
    setView(home.s, home.tx, home.ty, animate);
  }

  // Zoom by `factor`, keeping the wall point under (cx, cy) in place.
  function zoomAt(cx, cy, factor) {
    const { s, tx, ty } = state.view;
    const next = clamp(s * factor, minScale(), MAX_ZOOM);
    const k = next / s;
    setView(next, cx - (cx - tx) * k, cy - (cy - ty) * k);
  }

  function closeComposer() {
    state.recording?.stop();
    state.composer = null;
    $("#composer").hidden = true;
    toggleTools(false);
    $("#gifs").hidden = true;
    setComposerStatus("");
    $("#hint").hidden = postsFor(state.wallId).length > 0;
  }

  function resetDraft() {
    state.draft = emptyDraft();
    $("#text").value = "";
    autosize();
    renderAttachments();
  }

  function setComposerStatus(text, isError = false) {
    const status = $("#composerStatus");
    status.textContent = text;
    status.classList.toggle("error", isError);
  }

  function toggleTools(open) {
    const next = open ?? $("#tools").hidden;
    $("#tools").hidden = !next;
    $("#plus").setAttribute("aria-expanded", String(next));
  }

  function autosize() {
    const text = $("#text");
    text.style.height = "22px";
    text.style.height = `${Math.min(text.scrollHeight, 140)}px`;
  }

  function renderAttachments() {
    const wrap = $("#attachments");
    wrap.replaceChildren();
    const { image, gif, audio, peaks, seconds } = state.draft;
    const picture = gif || image;
    if (picture) {
      const item = element("div", "attachment");
      const preview = element("img");
      preview.src = picture;
      preview.alt = gif ? "GIF to post" : "Picture to post";
      item.append(preview, removeButton(gif ? "Remove GIF" : "Remove picture", () => Object.assign(state.draft, { image: "", gif: "" })));
      wrap.append(item);
    }
    if (audio) {
      const item = element("div", "attachment");
      item.append(svgPath(wavePath(peaks, 120, 30), 120, 30, "note-wave"), element("span", "attachment-time", `${Math.round(seconds)}s`));
      item.append(removeButton("Remove voice note", () => Object.assign(state.draft, { audio: "", peaks: [], seconds: 0 })));
      wrap.append(item);
    }
  }

  function removeButton(label, onRemove) {
    const button = iconButton("remove", "close", label);
    button.addEventListener("click", () => {
      onRemove();
      renderAttachments();
    });
    return button;
  }

  async function toggleRecording() {
    const button = $("#toolAudio");
    const time = $("#recordingTime");
    if (state.recording) {
      state.recording.stop();
      return;
    }
    try {
      setComposerStatus("");
      const recording = await Media.record({
        onTick: (seconds) => (time.textContent = `${Math.floor(seconds)}s`),
      });
      state.recording = recording;
      button.classList.add("recording");
      button.setAttribute("aria-label", "Stop recording");
      time.textContent = "0s";
      time.hidden = false;
      const result = await recording.done;
      Object.assign(state.draft, { audio: result.dataUrl, peaks: result.peaks, seconds: result.seconds });
      renderAttachments();
    } catch (error) {
      setComposerStatus(error.message, true);
    } finally {
      state.recording = null;
      button.classList.remove("recording");
      button.setAttribute("aria-label", "Record a voice note");
      time.hidden = true;
    }
  }

  // ---------- GIFs (GIPHY) ----------

  async function searchGifs(query) {
    const key = window.GIPHY_API_KEY;
    if (!key) throw new Error("GIFs need a GIPHY API key in giphy-config.js.");
    const endpoint = query ? "search" : "trending";
    const url = new URL(`https://api.giphy.com/v1/gifs/${endpoint}`);
    url.search = new URLSearchParams({ api_key: key, limit: "18", rating: "pg-13", ...(query && { q: query }) });
    const response = await fetch(url);
    const result = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(result?.data)) throw new Error("GIPHY didn't answer. Try again.");
    return result.data
      .map((gif) => ({
        url: gif.images?.fixed_width?.url || "",
        preview: gif.images?.fixed_width_small?.url || gif.images?.fixed_width?.url || "",
        title: gif.title || "GIF",
      }))
      .filter((gif) => /^https:\/\/media\d*\.giphy\.com\//.test(gif.url));
  }

  // Opens the GIF panel with its own search box, starting from `query` (the typed words, if any).
  function openGifs(query) {
    const input = $("#gifQuery");
    $("#gifs").hidden = false;
    $("#toolGif").classList.add("active");
    input.value = query;
    input.focus({ preventScroll: true });
    searchGifsInto(query);
  }

  let gifRun = 0;
  let gifTimer = 0;
  async function searchGifsInto(query) {
    clearTimeout(gifTimer);
    const run = (gifRun += 1);
    const grid = $("#gifGrid");
    grid.replaceChildren(element("p", "gif-message", query ? `Looking for “${query}”…` : "Loading GIFs…"));
    try {
      const gifs = await searchGifs(query);
      if (run !== gifRun) return;
      grid.replaceChildren();
      if (!gifs.length) grid.append(element("p", "gif-message", "No GIFs for that. Try other words."));
      gifs.forEach((gif) => {
        const button = element("button");
        button.type = "button";
        button.setAttribute("aria-label", `Use GIF: ${gif.title}`);
        const image = element("img");
        image.src = gif.preview;
        image.alt = "";
        image.loading = "lazy";
        button.append(image);
        button.addEventListener("click", () => {
          Object.assign(state.draft, { gif: gif.url, image: "" });
          hideGifs();
          renderAttachments();
        });
        grid.append(button);
      });
    } catch (error) {
      if (run === gifRun) grid.replaceChildren(element("p", "gif-message", error.message));
    }
  }

  function hideGifs() {
    gifRun += 1;
    clearTimeout(gifTimer);
    $("#gifs").hidden = true;
    $("#toolGif").classList.remove("active");
  }

  // ---------- posting ----------

  async function submit(event) {
    event.preventDefault();
    if (state.sending || !state.composer) return;
    // Saving to the shared wall needs a sign-in. Ask now, while the click still counts for the popup;
    // the draft stays put and goes up once you're in.
    if (Store.needsSignIn) {
      if (!state.recording && !$("#text").value.trim() && !state.draft.image && !state.draft.gif && !state.draft.audio) {
        setComposerStatus("Write something, or add a picture, a GIF or a voice note.", true);
        return;
      }
      setComposerStatus("Signing in…");
      try {
        await Store.signIn();
      } catch (error) {
        const closed = ["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(error.code);
        setComposerStatus(closed ? "Sign in to post on the wall." : "Couldn't sign in. Try again.", true);
        return;
      }
    }
    if (state.recording) {
      state.recording.stop();
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    const text = $("#text").value.trim();
    const { image, gif, audio, peaks } = state.draft;
    if (!text && !image && !gif && !audio) {
      setComposerStatus("Write something, or add a picture, a GIF or a voice note.", true);
      return;
    }
    state.sending = true;
    $("#post").disabled = true;
    setComposerStatus("Putting it up…");
    try {
      // Never on top of another post: it goes up at the nearest open spot to where you clicked.
      const size = await measurePost({ text, image, gif, audio, peaks });
      const open = findOpenSpot(state.composer.x, state.composer.y, size);
      const x = Number(clamp(open.x, -POSITION_LIMIT, POSITION_LIMIT).toFixed(4));
      const y = Number(clamp(open.y, -POSITION_LIMIT, POSITION_LIMIT).toFixed(4));
      const id = await Store.add({ wall: state.wallId, text, image, gif, audio, peaks, x, y });
      resetDraft();
      closeComposer();
      // Light the new note up where it landed, bringing it into view first if needed.
      state.fresh = id;
      if (!isInView(x, y)) focusOn(x, y);
      renderWall();
      if (state.arranged) arrangeByMeaning();
    } catch (error) {
      console.error(error);
      setComposerStatus(error.message || "That didn't go up. Try again.", true);
    } finally {
      state.sending = false;
      $("#post").disabled = false;
    }
  }

  // ---------- sharing ----------

  // Shares a wall's own link (from the wall page or a home card) and counts it.
  async function shareWall(wallId, report) {
    const wall = wallById(wallId);
    if (!wall) return;
    const url = new URL(`#wall/${encodeURIComponent(wall.id)}`, location.href.split("#")[0]).href;
    let shared = false;
    try {
      if (navigator.share) {
        await navigator.share({ title: `One Wall: ${wall.prompt}`, text: wall.prompt, url });
        shared = true;
      } else {
        await navigator.clipboard.writeText(url);
        shared = true;
        report("Link copied");
      }
    } catch (error) {
      if (error?.name !== "AbortError") report("Couldn't share right now");
    }
    if (shared) Store.share(wall.id).catch((error) => console.warn(error));
  }

  const flashTimers = new WeakMap();
  function flash(node, text) {
    node.textContent = text;
    clearTimeout(flashTimers.get(node));
    flashTimers.set(node, setTimeout(() => (node.textContent = ""), 2200));
  }

  // ---------- viewer ----------

  function openViewer(id, { focusComment = false } = {}) {
    const post = postById(id);
    if (!post) return;
    const dialog = $("#viewer");
    state.viewing = id;
    const body = $("#viewerBody");
    body.replaceChildren();

    const picture = post.gif || post.image;
    if (picture) {
      const image = element("img", "viewer-picture");
      image.src = picture;
      image.alt = post.gif ? "GIF posted to the wall" : "Picture posted to the wall";
      body.append(image);
    }
    if (post.text) body.append(element("p", "viewer-text", post.text));
    if (post.audio) body.append(buildPlayer(post));
    $("#viewerTime").textContent = `${timeAgo(post.createdAt)}${post.gif ? " · GIF via GIPHY" : ""}`;
    renderViewerActions();

    state.stopComments?.();
    $("#comments").replaceChildren();
    state.stopComments = Store.listenComments(id, renderComments);

    if (!dialog.open) dialog.showModal();
    if (focusComment) $("#commentText").focus();
  }

  function renderViewerActions() {
    const post = postById(state.viewing);
    const wrap = $("#viewerActions");
    wrap.replaceChildren();
    if (!post) return;
    const liked = readSet(LIKED_KEY);
    const like = iconButton("action like", "heart", liked.has(post.id) ? "Unlike" : "Like");
    like.classList.toggle("liked", liked.has(post.id));
    setCount(like, post.likes);
    like.addEventListener("click", () => toggleLike(post.id));
    const comment = iconButton("action comment", "comment", "Comment");
    setCount(comment, post.commentCount);
    comment.addEventListener("click", () => $("#commentText").focus());
    wrap.append(like, comment);
  }

  function renderComments(comments) {
    const list = $("#comments");
    list.replaceChildren(
      ...comments.map((comment) => {
        const item = element("li", null, comment.text);
        const time = element("time", null, timeAgo(comment.createdAt));
        time.dateTime = new Date(comment.createdAt).toISOString();
        item.append(time);
        return item;
      }),
    );
  }

  async function submitComment(event) {
    event.preventDefault();
    const input = $("#commentText");
    const text = input.value.trim();
    if (!text || !state.viewing) return;
    input.value = "";
    try {
      await Store.comment(state.viewing, text);
    } catch (error) {
      console.error(error);
      input.value = text;
    }
  }

  function buildPlayer(post) {
    const wrap = element("div", "player");
    const audio = new Audio(post.audio);
    audio.preload = "auto";
    const button = iconButton("play", "play", "Play voice note");

    const wave = element("div", "player-wave");
    const path = wavePath(post.peaks, 260, 44);
    const progress = svgPath(path, 260, 44, "wave-progress");
    wave.append(svgPath(path, 260, 44, "wave-base"), progress);

    const update = () => {
      const fraction = audio.duration && Number.isFinite(audio.duration) ? audio.currentTime / audio.duration : 0;
      progress.style.clipPath = `inset(0 ${(100 - fraction * 100).toFixed(1)}% 0 0)`;
    };
    const setPlaying = (playing) => {
      button.innerHTML = playing ? ICONS.pause : ICONS.play;
      button.setAttribute("aria-label", playing ? "Pause voice note" : "Play voice note");
    };
    audio.addEventListener("timeupdate", update);
    audio.addEventListener("ended", () => {
      setPlaying(false);
      audio.currentTime = 0;
      update();
    });
    button.addEventListener("click", () => {
      if (audio.paused) {
        audio.play().then(() => setPlaying(true)).catch(() => {});
      } else {
        audio.pause();
        setPlaying(false);
      }
    });
    $("#viewer").addEventListener("close", () => audio.pause(), { once: true });
    update();
    wrap.append(button, wave);
    return wrap;
  }

  // ---------- routing ----------

  function route() {
    const match = location.hash.match(/^#wall\/(.+)$/);
    const wall = match && wallById(decodeURIComponent(match[1]));
    if (wall) {
      if (state.wallId !== wall.id) {
        state.wallId = wall.id;
        state.viewSet = false;
        $("#notes").replaceChildren();
        state.meaning = new Map();
        closeComposer();
        resetDraft();
        setArranged(false);
      }
      $("#home").hidden = true;
      $("#wallView").hidden = false;
      if (!state.viewSet) {
        resetView();
        state.viewSet = true;
      }
      document.title = `${wall.prompt} · One Wall`;
      renderWall();
    } else {
      state.wallId = null;
      closeComposer();
      $("#wallView").hidden = true;
      $("#home").hidden = false;
      document.title = "One Wall";
      renderHome();
    }
  }

  function renderMode(mode) {
    const note = $("#modeNote");
    note.hidden = mode !== "local";
    note.textContent = "Saved in this browser only for now. The shared wall isn't switched on yet.";
    renderAccount();
  }

  // Top right: "Sign in", or your first name and "Sign out".
  function renderAccount() {
    const button = $("#account");
    button.hidden = !Store.canSignIn || Store.mode !== "shared";
    const user = Store.user;
    const name = user?.displayName?.split(" ")[0] || "";
    button.textContent = user ? (name ? `${name} · Sign out` : "Sign out") : "Sign in";
    button.title = user ? `Signed in${user.email ? ` as ${user.email}` : ""}` : "Sign in with Google to post";
  }

  // ---------- start ----------

  Store.onPosts((posts, mode) => {
    state.posts = posts;
    renderMode(mode);
    if (state.wallId) {
      renderWall();
      if (state.arranged) arrangeByMeaning();
    } else renderHome();
    if (state.viewing) renderViewerActions();
  });
  Store.onUser(() => {
    renderAccount();
    if (state.composer && !Store.needsSignIn && /sign in/i.test($("#composerStatus").textContent)) setComposerStatus("");
  });
  $("#account").addEventListener("click", async () => {
    try {
      if (Store.user) await Store.signOut();
      else await Store.signIn();
    } catch (error) {
      if (!["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(error.code)) console.error(error);
    }
  });
  Store.onWalls((walls) => {
    state.walls = walls;
    if (!state.wallId) renderHome();
  });

  // On the wall: a click (press without moving) opens the composer there, or moves it there.
  // Dragging moves the wall; two fingers on a touch screen pinch to zoom.
  const surface = $("#surface");
  const pointers = new Map();
  let gesture = null;

  const pinchInfo = () => {
    const [a, b] = [...pointers.values()];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  surface.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".note")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    surface.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      gesture = { type: "press", x: event.clientX, y: event.clientY, view: { ...state.view } };
    } else if (pointers.size === 2) {
      gesture = { type: "pinch", start: pinchInfo(), view: { ...state.view } };
    }
  });

  surface.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId) || !gesture) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (gesture.type === "press" && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > DRAG_THRESHOLD) {
      gesture.type = "pan";
      surface.classList.add("panning");
    }
    if (gesture.type === "pan") {
      setView(gesture.view.s, gesture.view.tx + event.clientX - gesture.x, gesture.view.ty + event.clientY - gesture.y);
    } else if (gesture.type === "pinch" && pointers.size === 2) {
      const now = pinchInfo();
      const { s, tx, ty } = gesture.view;
      const next = clamp(s * (now.distance / gesture.start.distance), minScale(), MAX_ZOOM);
      const k = next / s;
      setView(next, now.x - (gesture.start.x - tx) * k, now.y - (gesture.start.y - ty) * k);
    }
  });

  const endPointer = (event) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (event.type === "pointerup" && gesture?.type === "press") {
      if (state.arranged) setArrangeStatus("Switch back to where they were put to add to the wall.");
      else if (clickedComposerSpot(event.clientX, event.clientY)) closeComposer();
      else openComposerAt(event.clientX, event.clientY);
    }
    // Lifting one finger of a pinch shouldn't turn into a click or a jump.
    gesture = pointers.size ? { type: "done" } : null;
    if (!pointers.size) surface.classList.remove("panning");
  };
  surface.addEventListener("pointerup", endPointer);
  surface.addEventListener("pointercancel", endPointer);

  // Two-finger scroll (and trackpad pinch, which arrives as ctrl + wheel) zooms around the pointer.
  $("#wallView").addEventListener(
    "wheel",
    (event) => {
      if (event.target.closest(".composer, .gifs")) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const speed = event.ctrlKey ? 0.01 : 0.0022;
      zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY * unit * speed));
    },
    { passive: false },
  );
  // Safari reports trackpad pinches as gesture events.
  let lastGestureScale = 1;
  $("#wallView").addEventListener("gesturestart", (event) => {
    event.preventDefault();
    lastGestureScale = 1;
  });
  $("#wallView").addEventListener("gesturechange", (event) => {
    event.preventDefault();
    zoomAt(event.clientX, event.clientY, event.scale / lastGestureScale);
    lastGestureScale = event.scale;
  });

  $("#resetView").addEventListener("click", () => resetView(true));
  // A "screen" is the window, so positions are redrawn when it changes size.
  window.addEventListener("resize", () => {
    if (!state.wallId) return;
    renderWall();
    setView(state.view.s, state.view.tx, state.view.ty);
  });

  $("#plus").addEventListener("click", () => toggleTools());
  $("#toolImage").addEventListener("click", () => $("#imageInput").click());
  $("#imageInput").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setComposerStatus("Shrinking the picture…");
      Object.assign(state.draft, { image: await Media.shrinkImage(file), gif: "" });
      setComposerStatus("");
      renderAttachments();
    } catch (error) {
      setComposerStatus(error.message, true);
    }
  });
  $("#toolAudio").addEventListener("click", toggleRecording);
  $("#toolGif").addEventListener("click", () => ($("#gifs").hidden ? openGifs($("#text").value.trim()) : hideGifs()));
  // Results follow the search box as you type (after a short pause); Enter searches right away.
  $("#gifQuery").addEventListener("input", (event) => {
    clearTimeout(gifTimer);
    const query = event.target.value.trim();
    gifTimer = setTimeout(() => searchGifsInto(query), 350);
  });
  $("#gifQuery").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault(); // don't post the response
      searchGifsInto(event.target.value.trim());
    } else if (event.key === "Escape") {
      event.stopPropagation();
      hideGifs();
      $("#text").focus();
    }
  });

  $("#text").addEventListener("input", autosize);
  $("#text").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      $("#composer").requestSubmit();
    }
  });
  $("#composer").addEventListener("submit", submit);
  $("#share").addEventListener("click", () => shareWall(state.wallId, (text) => flash($("#shareStatus"), text)));
  $("#arrange").addEventListener("click", () => setArranged(!state.arranged));

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.composer && !$("#viewer").open) return closeComposer();
    // Just start typing on the wall: a printable key, not inside another field, no shortcut keys.
    if (!state.wallId || $("#viewer").open || state.arranged) return;
    if (event.key.length !== 1 || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
    if (event.target.closest?.("input, textarea, [contenteditable]")) return;
    event.preventDefault();
    startTyping(event.key);
  });

  // Remember where the mouse is over the wall, so typing posts there.
  $("#wallView").addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse") state.pointer = { x: event.clientX, y: event.clientY };
  });
  $("#wallView").addEventListener("pointerleave", () => (state.pointer = null));

  $("#commentForm").addEventListener("submit", submitComment);
  const viewer = $("#viewer");
  viewer.addEventListener("click", (event) => {
    if (event.target.closest("[data-close]")) return viewer.close();
    if (event.target !== viewer) return;
    // Clicks on the dialog's own padding also target it; only close for clicks on the backdrop.
    const box = viewer.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) viewer.close();
  });
  viewer.addEventListener("close", () => {
    state.stopComments?.();
    state.stopComments = null;
    state.viewing = null;
  });

  window.addEventListener("hashchange", route);
  route();
  Store.start();

  if (params.has("debug")) window.oneWall = { state, projectTo2D, renderWall, openComposerAt };
})();
