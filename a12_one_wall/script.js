(() => {
  const WALLS = window.ONE_WALL_PROMPTS;
  const Store = window.OneWallStore;
  const Media = window.OneWallMedia;

  const REPLICATE_PROXY_URL = "https://itp-ima-replicate-proxy.web.app/api/create_n_get";
  const EMBEDDING_MODEL = "beautyyuyanli/multilingual-e5-large:a06276a89f1a902d5fc225a9ca32b6e8e6292b7f3b136518878da97c458e2bad";
  const MINE_KEY = "one-wall-mine";
  const SIGN_ZONE = { x: 0.34, y: 0.24 }; // top-left corner kept clear for the prompt sign

  const $ = (selector) => document.querySelector(selector);
  const params = new URLSearchParams(location.search);

  const state = {
    posts: [],
    wallId: null,
    arrange: "scatter",
    vectors: new Map(), // post id → embedding
    meaning: new Map(), // post id → [x, y] when arranged by meaning
    draft: { image: "", audio: "", peaks: [], seconds: 0 },
    recording: null,
    sending: false,
    fresh: null,
  };

  // ---------- small helpers ----------

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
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

  function readMine() {
    try {
      return new Set(JSON.parse(localStorage.getItem(MINE_KEY) || "[]"));
    } catch {
      return new Set();
    }
  }

  function rememberMine(id) {
    const mine = readMine();
    mine.add(id);
    try {
      localStorage.setItem(MINE_KEY, JSON.stringify([...mine].slice(-200)));
    } catch {
      // not essential
    }
  }

  const wallById = (id) => WALLS.find((wall) => wall.id === id);
  const postsFor = (id) => state.posts.filter((post) => post.wall === id);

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

  // ---------- drawn marks ----------

  // A hand-drawn-looking squiggle, the same every time for the same seed (the sketches' placeholder marks).
  function squigglePath(seed, width, height, bumps = 4) {
    const random = seeded(seed);
    const mid = height / 2;
    let path = `M1 ${mid.toFixed(1)}`;
    let x = 1;
    const step = (width - 2) / bumps;
    for (let i = 0; i < bumps; i += 1) {
      const direction = i % 2 === 0 ? -1 : 1;
      const lift = (0.45 + random() * 0.5) * (mid - 1);
      const controlX = x + step / 2;
      const controlY = mid + direction * lift * 2;
      x += step;
      const endY = mid + (random() - 0.5) * height * 0.25;
      path += ` Q${controlX.toFixed(1)} ${controlY.toFixed(1)} ${x.toFixed(1)} ${endY.toFixed(1)}`;
    }
    return path;
  }

  // The recording's own shape: loud moments swing wide, quiet ones stay near the line.
  function wavePath(peaks, width, height) {
    if (!peaks?.length) return squigglePath(7, width, height, 8);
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
    path += ` L${last[0].toFixed(1)} ${mid.toFixed(1)}`;
    return path;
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

  const CARD_SHAPES = [
    "22px 46px 18px 30px / 30px 20px 42px 16px",
    "34px 16px 26px 20px / 18px 34px 16px 30px",
    "16px 28px 48px 18px / 24px 18px 40px 22px",
    "28px 22px 18px 40px / 16px 30px 24px 34px",
  ];

  function renderHome() {
    const list = $("#walls");
    list.replaceChildren();
    WALLS.forEach((wall, index) => {
      const posts = postsFor(wall.id);
      const card = element("a", "wall-card");
      card.href = `#wall/${encodeURIComponent(wall.id)}`;

      const face = element("div", "card-face sketch");
      face.style.setProperty("--shape", CARD_SHAPES[index % CARD_SHAPES.length]);
      face.append(element("span", "mini-sign"));
      posts.slice(0, 80).forEach((post) => {
        const mark = svgPath(squigglePath(hash(post.id), 30, 12, 3), 30, 12, "mini-mark");
        mark.style.left = `${post.x * 100}%`;
        mark.style.top = `${post.y * 100}%`;
        face.append(mark);
      });

      const prompt = element("p", "card-prompt", wall.prompt);
      const count = element("p", "card-count", posts.length ? `${posts.length} on the wall` : "Empty, for now");
      card.append(face, prompt, count);
      list.append(card);
    });
  }

  // ---------- one wall ----------

  function buildNote(post, mine) {
    const note = element("button", "note");
    note.type = "button";
    note.dataset.id = post.id;
    const random = seeded(hash(post.id));
    note.style.setProperty("--r", `${((random() - 0.5) * 7).toFixed(2)}deg`);
    if (mine) note.classList.add("mine");

    const labelParts = [];
    if (post.image) {
      const image = element("img", "note-image");
      image.src = post.image;
      image.alt = "";
      note.append(image);
      labelParts.push("a picture");
    }
    if (post.text) {
      const text = post.text.length > 140 ? `${post.text.slice(0, 137).trimEnd()}…` : post.text;
      note.append(element("span", "note-text", text));
      labelParts.push(`“${post.text.slice(0, 80)}”`);
    }
    if (post.audio) {
      const wave = svgPath(wavePath(post.peaks, 96, 26), 96, 26, "note-wave");
      note.append(wave);
      labelParts.push("a recording");
    }
    note.setAttribute("aria-label", `Open response: ${labelParts.join(", ")}`);
    note.addEventListener("click", () => openViewer(post));
    return note;
  }

  function placeNote(note, post) {
    let x = post.x;
    let y = post.y;
    let dim = false;
    if (state.arrange === "meaning") {
      const spot = state.meaning.get(post.id);
      if (spot) [x, y] = spot;
      else dim = true;
    }
    note.style.left = `${(x * 100).toFixed(2)}%`;
    note.style.top = `${(y * 100).toFixed(2)}%`;
    note.classList.toggle("dim", dim);
  }

  function renderWall() {
    const wall = wallById(state.wallId);
    if (!wall) return;
    $("#sign").textContent = wall.prompt;
    const posts = postsFor(wall.id);
    $("#empty").hidden = posts.length > 0;

    const container = $("#notes");
    const existing = new Map([...container.children].map((node) => [node.dataset.id, node]));
    const mine = readMine();
    // Oldest first so newer responses sit on top.
    [...posts].reverse().forEach((post) => {
      let note = existing.get(post.id);
      if (!note) {
        note = buildNote(post, mine.has(post.id));
        container.append(note);
        requestAnimationFrame(() => note.classList.add("in"));
      }
      existing.delete(post.id);
      placeNote(note, post);
      if (post.id === state.fresh) {
        note.classList.add("fresh");
        state.fresh = null;
        setTimeout(() => note.classList.remove("fresh"), 2400);
      }
    });
    existing.forEach((node) => node.remove());
  }

  // Somewhere open on the wall: the best of a handful of random spots, away from the sign and other notes.
  function pickSpot(wallId) {
    const others = postsFor(wallId);
    const aspect = 1.6;
    let best = { x: 0.5, y: 0.55 };
    let bestScore = -1;
    for (let i = 0; i < 40; i += 1) {
      const x = 0.07 + Math.random() * 0.86;
      const y = 0.1 + Math.random() * 0.8;
      if (x < SIGN_ZONE.x && y < SIGN_ZONE.y) continue;
      const nearest = others.reduce((min, post) => Math.min(min, Math.hypot((post.x - x) * aspect, post.y - y)), Infinity);
      const score = Math.min(nearest, 0.5) + Math.random() * 0.02;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
    return { x: Number(best.x.toFixed(4)), y: Number(best.y.toFixed(4)) };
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
      setArrangeStatus("By meaning needs at least three written responses on this wall.");
      state.meaning = new Map();
      renderWall();
      return;
    }
    const missing = written.filter((post) => !state.vectors.has(post.id));
    try {
      if (missing.length) {
        setArrangeStatus("Reading the wall…");
        for (let i = 0; i < missing.length; i += 40) {
          const batch = missing.slice(i, i + 40);
          const vectors = await getEmbeddings(batch.map((post) => `passage: ${post.text}`));
          batch.forEach((post, j) => state.vectors.set(post.id, vectors[j]));
        }
      }
      if (run !== meaningRun || state.arrange !== "meaning") return;
      const spots = fitTo(projectTo2D(written.map((post) => state.vectors.get(post.id))), [0.1, 0.9], [0.32, 0.88]);
      state.meaning = new Map(written.map((post, i) => [post.id, spots[i]]));
      const unread = postsFor(state.wallId).length - written.length;
      setArrangeStatus(
        `Close together means close in meaning.${unread ? " Pictures and recordings without words stay where they were put, faded." : ""}`,
      );
      renderWall();
    } catch (error) {
      if (run !== meaningRun) return;
      setArrangeStatus(error.message);
    }
  }

  function setArrangeStatus(text) {
    $("#arrangeStatus").textContent = text;
  }

  function setArrange(mode) {
    state.arrange = mode;
    document.querySelectorAll("[data-arrange]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.arrange === mode));
    });
    if (mode === "meaning") arrangeByMeaning();
    else {
      meaningRun += 1;
      setArrangeStatus("");
      renderWall();
    }
  }

  // ---------- viewer ----------

  function openViewer(post) {
    const dialog = $("#viewer");
    const body = $("#viewerBody");
    body.replaceChildren();
    $("#viewerPrompt").textContent = wallById(post.wall)?.prompt || "";
    $("#viewerTime").textContent = timeAgo(post.createdAt);

    if (post.image) {
      const image = element("img", "viewer-image");
      image.src = post.image;
      image.alt = post.text ? "Picture posted with the words below" : "Picture posted to the wall";
      body.append(image);
    }
    if (post.text) body.append(element("p", "viewer-text", post.text));
    if (post.audio) body.append(buildPlayer(post));
    dialog.showModal();
  }

  function buildPlayer(post) {
    const wrap = element("div", "player");
    const audio = new Audio(post.audio);
    audio.preload = "auto";
    const button = element("button", "play");
    button.type = "button";
    button.setAttribute("aria-label", "Play recording");
    button.textContent = "▶";

    const wave = element("div", "player-wave");
    const path = wavePath(post.peaks, 240, 48);
    const base = svgPath(path, 240, 48, "wave-base");
    const progress = svgPath(path, 240, 48, "wave-progress");
    wave.append(base, progress);

    const update = () => {
      const fraction = audio.duration && Number.isFinite(audio.duration) ? audio.currentTime / audio.duration : 0;
      progress.style.clipPath = `inset(0 ${(100 - fraction * 100).toFixed(1)}% 0 0)`;
    };
    audio.addEventListener("timeupdate", update);
    audio.addEventListener("ended", () => {
      button.textContent = "▶";
      button.setAttribute("aria-label", "Play recording");
      audio.currentTime = 0;
      update();
    });
    button.addEventListener("click", () => {
      if (audio.paused) {
        audio.play().catch(() => {});
        button.textContent = "❚❚";
        button.setAttribute("aria-label", "Pause recording");
      } else {
        audio.pause();
        button.textContent = "▶";
        button.setAttribute("aria-label", "Play recording");
      }
    });
    $("#viewer").addEventListener("close", () => audio.pause(), { once: true });
    update();
    wrap.append(button, wave);
    return wrap;
  }

  // ---------- composer ----------

  function setComposerStatus(text, isError = false) {
    const status = $("#composerStatus");
    status.textContent = text;
    status.classList.toggle("error", isError);
  }

  function renderAttachments() {
    const wrap = $("#attachments");
    wrap.replaceChildren();
    const { image, audio, peaks, seconds } = state.draft;
    if (image) {
      const item = element("div", "attachment");
      const preview = element("img", "attachment-image");
      preview.src = image;
      preview.alt = "Picture to post";
      item.append(preview, removeButton("Remove picture", () => (state.draft.image = "")));
      wrap.append(item);
    }
    if (audio) {
      const item = element("div", "attachment");
      item.append(svgPath(wavePath(peaks, 96, 26), 96, 26, "attachment-wave"));
      item.append(element("span", "attachment-time", `${seconds.toFixed(0)}s`));
      item.append(removeButton("Remove recording", () => Object.assign(state.draft, { audio: "", peaks: [], seconds: 0 })));
      wrap.append(item);
    }
    wrap.hidden = !wrap.children.length;
  }

  function removeButton(label, onRemove) {
    const button = element("button", "remove", "×");
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => {
      onRemove();
      renderAttachments();
    });
    return button;
  }

  function clearDraft() {
    state.recording?.stop();
    state.draft = { image: "", audio: "", peaks: [], seconds: 0 };
    $("#text").value = "";
    autosize();
    renderAttachments();
    toggleTray(false);
    setComposerStatus("");
  }

  function toggleTray(open) {
    const tray = $("#tray");
    const next = open ?? tray.hidden;
    tray.hidden = !next;
    $("#plus").setAttribute("aria-expanded", String(next));
    $("#plus").classList.toggle("open", next);
  }

  function autosize() {
    const text = $("#text");
    text.style.height = "auto";
    text.style.height = `${Math.min(text.scrollHeight, 160)}px`;
  }

  async function toggleRecording() {
    const label = $("#audioLabel");
    const button = $("#addAudio");
    if (state.recording) {
      state.recording.stop();
      return;
    }
    try {
      setComposerStatus("");
      const recording = await Media.record({
        onTick: (seconds) => (label.textContent = `stop · ${seconds.toFixed(0)}s / ${Media.AUDIO_MAX_SECONDS}s`),
      });
      state.recording = recording;
      button.classList.add("recording");
      label.textContent = "stop · 0s";
      const result = await recording.done;
      Object.assign(state.draft, { audio: result.dataUrl, peaks: result.peaks, seconds: result.seconds });
      renderAttachments();
    } catch (error) {
      setComposerStatus(error.message, true);
    } finally {
      state.recording = null;
      button.classList.remove("recording");
      label.textContent = "audio";
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (state.sending) return;
    if (state.recording) {
      state.recording.stop();
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    const text = $("#text").value.trim();
    const { image, audio, peaks } = state.draft;
    if (!text && !image && !audio) {
      setComposerStatus("Write something, or add a picture or a recording.", true);
      return;
    }
    state.sending = true;
    $("#post").disabled = true;
    setComposerStatus("Putting it up…");
    try {
      const spot = pickSpot(state.wallId);
      const id = await Store.add({ wall: state.wallId, text, image, audio, peaks, ...spot });
      rememberMine(id);
      state.fresh = id;
      clearDraft();
      renderWall();
      if (state.arrange === "meaning") arrangeByMeaning();
    } catch (error) {
      console.error(error);
      setComposerStatus(error.message || "That didn't go up. Try again.", true);
    } finally {
      state.sending = false;
      $("#post").disabled = false;
    }
  }

  // ---------- routing ----------

  function route() {
    const match = location.hash.match(/^#wall\/(.+)$/);
    const wall = match && wallById(decodeURIComponent(match[1]));
    if (wall) {
      if (state.wallId !== wall.id) {
        state.wallId = wall.id;
        $("#notes").replaceChildren();
        state.meaning = new Map();
        clearDraft();
        setArrange("scatter");
      }
      $("#home").hidden = true;
      $("#wallView").hidden = false;
      document.title = `${wall.prompt} · One Wall`;
      renderWall();
      $("#wallScroll").scrollLeft = 0;
    } else {
      state.wallId = null;
      state.recording?.stop();
      $("#wallView").hidden = true;
      $("#home").hidden = false;
      document.title = "One Wall";
      renderHome();
    }
  }

  function renderMode(mode) {
    document.querySelectorAll("[data-mode-note]").forEach((note) => {
      note.hidden = mode !== "local";
      note.textContent = "Saved in this browser only for now. The shared wall isn't switched on yet.";
    });
  }

  // ---------- start ----------

  Store.onChange((posts, mode) => {
    state.posts = posts;
    renderMode(mode);
    if (state.wallId) {
      renderWall();
      if (state.arrange === "meaning") arrangeByMeaning();
    } else renderHome();
  });

  document.querySelectorAll("[data-arrange]").forEach((button) => {
    button.addEventListener("click", () => setArrange(button.dataset.arrange));
  });
  $("#plus").addEventListener("click", () => toggleTray());
  $("#addImage").addEventListener("click", () => $("#imageInput").click());
  $("#imageInput").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setComposerStatus("Shrinking the picture…");
      state.draft.image = await Media.shrinkImage(file);
      setComposerStatus("");
      renderAttachments();
    } catch (error) {
      setComposerStatus(error.message, true);
    }
  });
  $("#addAudio").addEventListener("click", toggleRecording);
  $("#text").addEventListener("input", autosize);
  $("#text").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      $("#composer").requestSubmit();
    }
  });
  $("#composer").addEventListener("submit", submit);

  $("#aboutOpen").addEventListener("click", () => $("#about").showModal());
  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target.closest("[data-close]")) return dialog.close();
      if (event.target !== dialog) return;
      // Clicks on the dialog's own padding also target it; only close for clicks on the backdrop.
      const box = dialog.getBoundingClientRect();
      const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      if (!inside) dialog.close();
    });
  });

  window.addEventListener("hashchange", route);
  renderAttachments();
  route();
  Store.start();

  if (params.has("debug")) window.oneWall = { state, pickSpot, projectTo2D, renderWall };
})();
