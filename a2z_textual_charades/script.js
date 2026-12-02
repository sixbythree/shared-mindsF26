// Cloud models, reached through the ITP Replicate proxy. Used when the faster options below aren't available.
const REPLICATE_PROXY_URL = "https://itp-ima-replicate-proxy.web.app/api/create_n_get";
const GUESSER_MODEL = "openai/gpt-4o-mini";
const EMBEDDING_MODEL = "beautyyuyanli/multilingual-e5-large:a06276a89f1a902d5fc225a9ca32b6e8e6292b7f3b136518878da97c458e2bad";
// Fast path 1: if Ollama is running on this computer, the guesser runs locally (~0.5s instead of ~2.5s).
const OLLAMA_URL = "http://localhost:11434";
const LOCAL_GUESSER_MODEL = "gemma4:e2b";
// Fast path 2: embeddings run inside the browser with Transformers.js (~23MB download once, then milliseconds).
const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
const BROWSER_EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const GAME_SECONDS = 90;
const MAX_CLUES = 8;
const WORDS = window.CHARADES_WORDS;

const board = document.querySelector("#board");
const targetMarker = document.querySelector("#target-marker");
const targetWordEl = document.querySelector("#target-word");
const timerEl = document.querySelector("#timer");
const scoreEl = document.querySelector("#score");
const worthEl = document.querySelector("#worth");
const worthDetail = document.querySelector("#worth-detail");
const pointsPop = document.querySelector("#points-pop");
const engineStatusEls = document.querySelectorAll(".engine-status");
const tutorial = document.querySelector("#tutorial");
const tutorialSpotlight = document.querySelector("#tutorial-spotlight");
const tutorialCard = document.querySelector("#tutorial-card");
const tutorialStep = document.querySelector("#tutorial-step");
const tutorialTitle = document.querySelector("#tutorial-title");
const tutorialText = document.querySelector("#tutorial-text");
const tutorialBack = document.querySelector("#tutorial-back");
const tutorialNext = document.querySelector("#tutorial-next");
const TUTORIAL_SEEN_KEY = "charades-tutorial-seen";
const hintButton = document.querySelector("#hint-button");
const hintEl = document.querySelector("#hint");
const menuButton = document.querySelector("#menu-button");
const menuList = document.querySelector("#menu-list");
const roundsPanel = document.querySelector("#rounds-panel");
// Hints per word: first what the word means, then the first letters of suggested clues.
const MAX_HINTS = 3;
const clueForm = document.querySelector("#clue-form");
const clueInput = document.querySelector("#clue");
const clueButton = document.querySelector("#clue-button");
const skipButton = document.querySelector("#skip-button");
const clueTrail = document.querySelector("#clue-trail");
const resolutionInput = document.querySelector("#resolution");
const resolutionValue = document.querySelector("#resolution-value");
const resolutionNote = document.querySelector("#resolution-note");
const statusMessage = document.querySelector("#status");
const leaderboard = document.querySelector("#leaderboard");
const roundFeed = document.querySelector("#round-feed");
const intro = document.querySelector("#intro");
const startForm = document.querySelector("#start-form");
const playingAs = document.querySelector("#playing-as");
const sidePanel = document.querySelector("#side-panel");
const playersToggle = document.querySelector("#players-toggle");
const playersClose = document.querySelector("#players-close");
const signedOutSection = document.querySelector("#signed-out");
const signedInSection = document.querySelector("#signed-in");
const signInButton = document.querySelector("#sign-in-button");
const signOutButton = document.querySelector("#sign-out-button");
const authStatus = document.querySelector("#auth-status");
const gameOver = document.querySelector("#game-over");
const finalScore = document.querySelector("#final-score");
const finalDetail = document.querySelector("#final-detail");
const againButton = document.querySelector("#again-button");

const app = firebase.initializeApp(window.firebaseConfig);
const database = app.firestore();
const auth = app.auth();
const playersCollection = database.collection("charadesPlayers");
const roundsCollection = database.collection("charadesRounds");
const LIVE_WINDOW_MS = 3 * 60 * 1000;
// Players sign in with Google; their leaderboard row is keyed by their account ID.
let currentUser = null;
// Players who share a first name get different colors (uid → color index).
const nameColors = new Map();
let latestRounds = [];

const game = {
  playerName: "",
  score: 0,
  bestScore: 0,
  wordsSolved: 0,
  timeLeft: GAME_SECONDS,
  timerId: null,
  active: false,
  busy: false,
  target: "",
  clues: [],
  guesses: new Map(),
  usedTargets: new Set(),
  // Hottest resolution used for a clue this round; it sets the round's point multiplier.
  roundHeat: 0,
  // Hint text for this word (fetched on the first Hint press) and how many hints were shown.
  hintData: null,
  hintsUsed: 0,
  paused: false,
};

// Which engine each job uses: "local"/"browser" when the fast path works, "cloud" otherwise.
const engines = { guesser: "checking", embeddings: "loading", progress: 0 };
const embeddingCache = new Map();
const embedderReady = loadBrowserEmbedder();
detectOllama();

updateResolutionNote();
listenToLeaderboard();
listenToRoundFeed();

auth.onAuthStateChanged(async (user) => {
  currentUser = user;
  signedOutSection.hidden = Boolean(user);
  signedInSection.hidden = !user;
  authStatus.textContent = user ? `Signed in as ${user.email}` : "";
  game.usedTargets = new Set();
  if (!user) return;
  game.playedWordsLoading = loadPlayedWords(user.uid);
  const saved = await playersCollection.doc(user.uid).get().catch(() => null);
  game.bestScore = saved?.data()?.bestScore ?? 0;
  playingAs.textContent = firstName(user);
});

signInButton.addEventListener("click", async () => {
  authStatus.textContent = "";
  try {
    await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
  } catch (error) {
    if (error.code !== "auth/popup-closed-by-user" && error.code !== "auth/cancelled-popup-request") {
      authStatus.textContent = `Couldn't sign in: ${error.message}`;
    }
  }
});

signOutButton.addEventListener("click", () => auth.signOut());

startForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) return;
  await game.playedWordsLoading;
  game.playerName = firstName(currentUser);
  intro.hidden = true;
  startGame();
  if (!tutorialSeen()) openTutorial();
});

// Menu: Tutorial, Recent rounds, How it works.
menuButton.addEventListener("click", () => setMenuOpen(menuList.hidden));
menuList.addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  setMenuOpen(false);
  if (action === "tutorial" && game.active) openTutorial();
  if (action === "rounds") setRoundsOpen(true);
});
document.addEventListener("click", (event) => {
  if (!menuList.hidden && !event.target.closest(".menu")) setMenuOpen(false);
});
document.querySelector("#rounds-close").addEventListener("click", () => setRoundsOpen(false));

hintButton.addEventListener("click", showHint);
document.querySelector("#tutorial-skip").addEventListener("click", closeTutorial);
tutorialBack.addEventListener("click", () => showTutorialStep(tutorialIndex - 1));
tutorialNext.addEventListener("click", () => {
  if (tutorialIndex === TUTORIAL_STEPS.length - 1) closeTutorial();
  else showTutorialStep(tutorialIndex + 1);
});
window.addEventListener("resize", () => {
  if (!tutorial.hidden) showTutorialStep(tutorialIndex);
});

againButton.addEventListener("click", () => {
  gameOver.hidden = true;
  startGame();
});

resolutionInput.addEventListener("input", () => {
  updateResolutionNote();
  renderWorth();
});

// On phones the leaderboard is a slide-in panel instead of a column.
playersToggle.addEventListener("click", () => setPlayersOpen(!sidePanel.classList.contains("open")));
playersClose.addEventListener("click", () => setPlayersOpen(false));
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (!tutorial.hidden) closeTutorial();
  else if (!menuList.hidden) setMenuOpen(false);
  else if (!roundsPanel.hidden) setRoundsOpen(false);
  else setPlayersOpen(false);
});

skipButton.addEventListener("click", async () => {
  if (!game.active || game.busy) return;
  await recordRound(false, 0);
  setStatus(`Skipped. The word was “${game.target}”.`);
  nextRound();
});

clueForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!game.active || game.busy) return;

  const clue = clueInput.value.trim().toLowerCase();
  const problem = validateClue(clue);
  if (problem) {
    setStatus(problem, "error");
    return;
  }

  game.clues.push(clue);
  addClueToTrail(clue);
  clueInput.value = "";
  setBusy(true);
  setStatus("The machine is guessing…");

  try {
    const resolution = Number(resolutionInput.value);
    const [englishClue, guesses] = await Promise.all([translateToEnglish(clue), getGuesses(game.clues, resolution)]);
    if (revealsTarget(englishClue)) {
      game.clues.pop();
      clueTrail.lastElementChild?.remove();
      setStatus(`“${clue}” means “${englishClue}”: no translating “${game.target}”!`, "error");
      return;
    }
    game.roundHeat = Math.max(game.roundHeat, resolution);
    const freshGuesses = guesses.filter((word) => !game.guesses.has(word));
    if (freshGuesses.length === 0) {
      setStatus("No new guesses. Try a different angle.");
      return;
    }

    setStatus(engines.embeddings === "loading" ? "Finishing the closeness-map download (first visit only)…" : "Measuring how close each guess is…");
    const embeddings = await getEmbeddings([game.target, ...freshGuesses]);
    const [targetEmbedding, ...guessEmbeddings] = embeddings;
    freshGuesses.forEach((word, index) => {
      game.guesses.set(word, { similarity: cosineSimilarity(targetEmbedding, guessEmbeddings[index]), clueIndex: game.clues.length - 1 });
    });
    layoutGuesses(resolution);

    const hit = freshGuesses.find((word) => sameWord(word, game.target));
    if (hit) {
      await solveRound(hit);
      return;
    }

    const closest = freshGuesses.reduce((best, word) => (game.guesses.get(word).similarity > game.guesses.get(best).similarity ? word : best));
    const next = roundWorth(game.clues.length + 1, Math.max(game.roundHeat, resolution));
    setStatus(`Closest guess: “${closest}”. ${game.clues.length >= MAX_CLUES ? "Out of clues: skip to a new word." : `Give another clue — it's now worth ${next.points}.`}`);
  } catch (error) {
    game.clues.pop();
    clueTrail.lastElementChild?.remove();
    setStatus(error instanceof Error ? error.message : "Something went wrong. Try again.", "error");
  } finally {
    setBusy(false);
    renderWorth();
  }
});

function startGame() {
  game.score = 0;
  game.wordsSolved = 0;
  game.timeLeft = GAME_SECONDS;
  game.active = true;
  scoreEl.textContent = "0";
  renderTimer();
  savePlayer(true);
  nextRound();
  setBusy(false);
  clearInterval(game.timerId);
  game.timerId = setInterval(tick, 1000);
}

function tick() {
  // The clock pauses while the models think (so slow responses don't cost the player time)
  // and while the tutorial is open.
  if (game.busy || game.paused) return;
  game.timeLeft -= 1;
  renderTimer();
  if (game.timeLeft <= 0) endGame();
}

async function endGame() {
  clearInterval(game.timerId);
  game.active = false;
  setBusy(false);
  if (game.clues.length > 0) await recordRound(false, 0);
  game.bestScore = Math.max(game.bestScore, game.score);
  savePlayer(false);
  finalScore.textContent = `${game.score} ${game.score === 1 ? "point" : "points"}`;
  finalDetail.textContent = `You got the machine to say ${game.wordsSolved} ${game.wordsSolved === 1 ? "word" : "words"}. The last word was “${game.target}”.`;
  gameOver.hidden = false;
}

function nextRound() {
  if (game.usedTargets.size >= WORDS.length) game.usedTargets.clear();
  const remaining = WORDS.filter((word) => !game.usedTargets.has(word));
  game.target = remaining[Math.floor(Math.random() * remaining.length)];
  game.usedTargets.add(game.target);
  game.clues = [];
  game.roundHeat = 0;
  game.hintData = null;
  game.hintsUsed = 0;
  hintEl.hidden = true;
  hintEl.replaceChildren();
  game.guesses.clear();
  clueTrail.replaceChildren();
  board.querySelectorAll(".guess").forEach((element) => element.remove());
  targetWordEl.textContent = game.target;
  targetMarker.textContent = game.target;
  targetMarker.classList.remove("solved");
  renderWorth();
  clueInput.focus();
}

async function solveRound(word) {
  const { cluePoints, multiplier, points } = roundWorth(game.clues.length, game.roundHeat);
  game.score += points;
  game.wordsSolved += 1;
  scoreEl.textContent = String(game.score);
  targetMarker.classList.add("solved");
  showPointsPop(points);
  setStatus(`Got it! The machine said “${word}” after ${game.clues.length} ${game.clues.length === 1 ? "clue" : "clues"}. +${points} (${cluePoints} for clues × ${multiplier.toFixed(1)} for resolution ${game.roundHeat})`, "success");
  await Promise.all([recordRound(true, points), savePlayer(true)]);
  await wait(1400);
  if (game.active) nextRound();
}

function validateClue(clue) {
  if (!clue) return "Type a clue first.";
  if (game.clues.length >= MAX_CLUES) return "That's all the clues for this word. Skip to try another.";
  if (revealsTarget(clue)) return `No saying “${game.target}” or part of it!`;
  if (game.clues.includes(clue)) return "You already gave that clue.";
  return "";
}

function revealsTarget(text) {
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  return words.some((word) => sameWord(word, game.target) || containsTarget(word) || (word.length > 3 && game.target.includes(word)));
}

// Short secret words hide inside unrelated words ("ant" in "giant", "ring" in "bring"),
// so for them only clue words that start with the secret word count ("antelope", "ringtone").
function containsTarget(word) {
  return game.target.length < 5 ? word.startsWith(game.target) : word.includes(game.target);
}

// Words this player has already played, from their saved rounds, so new games skip them
// until the whole list has been played (nextRound starts over once everything is used).
async function loadPlayedWords(uid) {
  const snapshot = await roundsCollection.where("uid", "==", uid).get().catch(() => null);
  snapshot?.docs.forEach((doc) => {
    const target = doc.data().target;
    if (WORDS.includes(target)) game.usedTargets.add(target);
  });
}

// The embedding model is multilingual, so a translated clue ("chatte" for cat) can't be told apart
// from a related word by similarity alone; translating first lets the same rule catch it.
// The examples help the small local model, which otherwise tends to leave foreign words untranslated.
async function translateToEnglish(clue) {
  const prompt = [
    "You check clues in a word game for words from other languages. Translate the text into English word for word.",
    "Many foreign words look like English, so translate every word that has a meaning in any language.",
    'Examples: "perro" -> "dog"; "mizu" -> "water"; "schnell auto" -> "fast car"; "fluffy pet" -> "fluffy pet".',
    `Text: "${clue}". Respond with only the English text, lowercase.`,
  ].join(" ");
  const text = await askGuesser(prompt, 0);
  return text.trim().toLowerCase().replace(/^["']|["'.]$/g, "");
}

async function getGuesses(clues, resolution) {
  const count = guessCount(resolution);
  const prompt = [
    "You are the guesser in a game of charades played with words.",
    "The other player is describing a single secret word without saying it.",
    `Their clues so far, in order: ${clues.map((clue) => `"${clue}"`).join(", ")}.`,
    `Give ${count} different single-word guesses for the secret word, most likely first.`,
    "Respond with only a JSON array of lowercase words.",
  ].join(" ");
  const text = await askGuesser(prompt, guessTemperature(resolution));
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) throw new Error("The guesser's answer couldn't be read. Try again.");

  const clueWords = new Set(clues.flatMap((clue) => clue.split(/[^a-z]+/)));
  const words = JSON.parse(match[0])
    .map((word) => String(word).toLowerCase().trim())
    .filter((word) => /^[a-z][a-z-]*$/.test(word) && !clueWords.has(word));
  return [...new Set(words)].slice(0, count);
}

// Sends a prompt to the local model when Ollama is running, otherwise to the cloud model.
// If the local model stops answering mid-game, it switches to the cloud for the rest of the visit.
async function askGuesser(prompt, temperature, { json = false } = {}) {
  if (engines.guesser === "local") {
    try {
      const response = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: "POST",
        body: JSON.stringify({
          model: LOCAL_GUESSER_MODEL,
          messages: [{ role: "user", content: prompt }],
          stream: false,
          think: false,
          keep_alive: "30m",
          // JSON mode makes the small model return valid JSON instead of a code block.
          ...(json ? { format: "json" } : {}),
          options: { temperature },
        }),
      });
      if (!response.ok) throw new Error(`Ollama answered HTTP ${response.status}`);
      const data = await response.json();
      return data.message?.content ?? "";
    } catch (error) {
      console.warn("Local guesser failed, switching to the cloud", error);
      engines.guesser = "cloud";
      renderEngineStatus();
    }
  }
  const prediction = await runModel({ model: GUESSER_MODEL, input: { prompt, temperature } });
  return Array.isArray(prediction.output) ? prediction.output.join("") : String(prediction.output ?? "");
}

// Embeddings come from the in-browser model when it loaded, otherwise from the cloud.
// Words are cached per engine, so the secret word is only embedded once per round.
async function getEmbeddings(texts) {
  const extractor = await embedderReady;
  const key = (text) => `${engines.embeddings}:${text}`;
  const missing = [...new Set(texts.filter((text) => !embeddingCache.has(key(text))))];
  if (missing.length > 0) {
    let vectors;
    if (extractor) {
      const output = await extractor(missing, { pooling: "mean", normalize: true });
      vectors = output.tolist();
    } else {
      const prediction = await runModel({ version: EMBEDDING_MODEL, input: { texts: JSON.stringify(missing) } });
      vectors = prediction.output;
    }
    if (!Array.isArray(vectors) || vectors.length !== missing.length) {
      throw new Error("The embedding model returned an unexpected result. Try again.");
    }
    missing.forEach((text, index) => embeddingCache.set(key(text), vectors[index]));
  }
  return texts.map((text) => embeddingCache.get(key(text)));
}

// Checks for Ollama on this computer. Browsers only allow this from pages served on localhost,
// so on the public site the check fails quietly and the game uses the cloud guesser.
async function detectOllama() {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(1500) });
    const { models = [] } = await response.json();
    if (!models.some((model) => model.name === LOCAL_GUESSER_MODEL)) throw new Error(`${LOCAL_GUESSER_MODEL} isn't installed`);
    engines.guesser = "local";
    // Loading the model takes a few seconds the first time, so do it now instead of on the first clue.
    fetch(`${OLLAMA_URL}/api/generate`, { method: "POST", body: JSON.stringify({ model: LOCAL_GUESSER_MODEL, keep_alive: "30m" }) }).catch(() => {});
  } catch {
    engines.guesser = "cloud";
  }
  renderEngineStatus();
}

// Downloads the embedding model into the browser (cached after the first visit).
// Resolves to null if it can't load, and the game falls back to cloud embeddings.
async function loadBrowserEmbedder() {
  try {
    const { pipeline } = await import(TRANSFORMERS_URL);
    const files = new Map();
    const extractor = await pipeline("feature-extraction", BROWSER_EMBEDDING_MODEL, {
      dtype: "q8",
      progress_callback: (event) => {
        if (event.status !== "progress" || !event.total) return;
        files.set(event.file, event);
        const all = [...files.values()];
        engines.progress = all.reduce((sum, file) => sum + file.loaded, 0) / all.reduce((sum, file) => sum + file.total, 0);
        renderEngineStatus();
      },
    });
    engines.embeddings = "browser";
    renderEngineStatus();
    return extractor;
  } catch (error) {
    console.warn("Browser embeddings unavailable, using the cloud", error);
    engines.embeddings = "cloud";
    renderEngineStatus();
    return null;
  }
}

function renderEngineStatus() {
  const guesser = {
    checking: "checking for a local model…",
    local: `${LOCAL_GUESSER_MODEL} on this computer`,
    cloud: `${GUESSER_MODEL} in the cloud`,
  }[engines.guesser];
  const embeddings = {
    loading: `loading in your browser… ${Math.round(engines.progress * 100)}%`,
    browser: "in your browser",
    cloud: "in the cloud",
  }[engines.embeddings];
  engineStatusEls.forEach((element) => {
    element.textContent = `Guesser: ${guesser} · Closeness map: ${embeddings}`;
  });
}

async function runModel(body) {
  const response = await fetch(REPLICATE_PROXY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const prediction = await response.json().catch(() => null);
  if (!response.ok || prediction?.status === "failed" || prediction?.error) {
    const detail = prediction?.detail ?? prediction?.error;
    throw new Error(typeof detail === "string" ? detail : `The model request failed (HTTP ${response.status}).`);
  }
  return prediction;
}

function layoutGuesses(resolution) {
  // The secret word itself is shown by the center marker, so it never gets its own label.
  const guesses = [...game.guesses].filter(([word]) => !sameWord(word, game.target));
  if (guesses.length === 0) return;
  const similarities = guesses.map(([, guess]) => guess.similarity);
  const min = Math.min(...similarities);
  const max = Math.max(...similarities);
  const spread = 0.45 + resolution * 0.055;
  const maxRadius = Math.min(board.clientWidth, board.clientHeight) * 0.46;
  const placed = [labelBox(0, 0, targetMarker)];

  for (const [word, guess] of guesses) {
    const closeness = max === min ? 0.5 : (guess.similarity - min) / (max - min);
    let element = board.querySelector(`.guess[data-word="${CSS.escape(word)}"]`);
    if (!element) {
      element = document.createElement("span");
      element.className = "guess";
      element.dataset.word = word;
      element.textContent = word;
      element.dataset.clue = String(guess.clueIndex % 4);
      element.style.fontSize = `${0.8 + closeness * 0.7}rem`;
      guess.jitter = (Math.random() - 0.5) * 0.12 * resolution / 10;
      board.append(element);
    }
    const radius = maxRadius * (0.24 + (1 - closeness + guess.jitter) * 0.76 * spread);
    guess.angle ??= findOpenAngle(radius, element, placed);
    const box = labelBox(guess.angle, radius, element);
    placed.push(box);
    element.style.transform = `translate(calc(-50% + ${box.x}px), calc(-50% + ${box.y}px))`;
    element.style.fontSize = `${0.8 + closeness * 0.7}rem`;
    element.title = `similarity ${guess.similarity.toFixed(3)}`;
  }
}

function labelBox(angle, radius, element) {
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius * 0.82,
    width: element.offsetWidth + 16,
    height: element.offsetHeight + 8,
  };
}

// Tries random directions and keeps the one whose label overlaps the fewest existing labels.
function findOpenAngle(radius, element, placed) {
  let bestAngle = 0;
  let bestOverlap = Infinity;
  for (let attempt = 0; attempt < 36 && bestOverlap > 0; attempt += 1) {
    const angle = Math.random() * Math.PI * 2;
    const box = labelBox(angle, radius, element);
    const overlap = placed.reduce((total, other) => total + overlapArea(box, other), 0);
    if (overlap < bestOverlap) {
      bestAngle = angle;
      bestOverlap = overlap;
    }
  }
  return bestAngle;
}

function overlapArea(a, b) {
  const width = Math.min(a.x + a.width / 2, b.x + b.width / 2) - Math.max(a.x - a.width / 2, b.x - b.width / 2);
  const height = Math.min(a.y + a.height / 2, b.y + b.height / 2) - Math.max(a.y - a.height / 2, b.y - b.height / 2);
  return Math.max(0, width) * Math.max(0, height);
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function sameWord(a, b) {
  const normalize = (word) => word.toLowerCase().replace(/[^a-z]/g, "").replace(/(es|s)$/, "");
  return normalize(a) === normalize(b);
}

function guessCount(resolution) {
  return 3 + resolution * 2;
}

function guessTemperature(resolution) {
  return Math.round((0.2 + resolution * 0.12) * 100) / 100;
}

// Colder is harder, so it pays more: ×3 at resolution 1 down to ×1 at resolution 10.
function heatMultiplier(resolution) {
  return 1 + (10 - resolution) * 2 / 9;
}

// Points for solving a word: 5 for the first clue, 1 less for each extra clue (never below 1),
// times the multiplier of the highest resolution used on that word.
function roundWorth(cluesUsed, heat) {
  const cluePoints = Math.max(1, 6 - cluesUsed);
  const multiplier = heatMultiplier(heat);
  return { cluePoints, multiplier, points: Math.round(cluePoints * multiplier) };
}

// "Worth" shows what the word pays if the next clue gets it, at the current resolution.
function renderWorth() {
  updateResolutionNote();
  if (!game.target) return;
  if (game.clues.length >= MAX_CLUES) {
    worthEl.textContent = "0";
    worthDetail.textContent = "out of clues";
    return;
  }
  const heat = Math.max(game.roundHeat, Number(resolutionInput.value));
  const { cluePoints, multiplier, points } = roundWorth(game.clues.length + 1, heat);
  worthEl.textContent = String(points);
  worthDetail.textContent = `${cluePoints} × ${multiplier.toFixed(1)}`;
}

function showPointsPop(points) {
  pointsPop.textContent = `+${points}`;
  pointsPop.classList.remove("show");
  void pointsPop.offsetWidth; // restarts the animation
  pointsPop.classList.add("show");
}

function updateResolutionNote() {
  const resolution = Number(resolutionInput.value);
  resolutionValue.textContent = String(resolution);
  const locked = game.roundHeat > resolution ? ` (this word stays ×${heatMultiplier(game.roundHeat).toFixed(1)})` : "";
  resolutionNote.textContent = `${guessCount(resolution)} guesses · ×${heatMultiplier(resolution).toFixed(1)} points${locked}`;
}

function addClueToTrail(clue) {
  const item = document.createElement("li");
  item.textContent = clue;
  item.dataset.clue = String((game.clues.length - 1) % 4);
  clueTrail.append(item);
}

function setMenuOpen(open) {
  menuList.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
}

function setRoundsOpen(open) {
  roundsPanel.hidden = !open;
  if (open) setPlayersOpen(false);
}

// ---------- Hints ----------
// Press 1: what the secret word means. Presses 2 and 3: the first two letters of a good clue.
// The hint text comes from the same guesser model, asked once per word.

async function showHint() {
  if (!game.active || game.busy || game.hintsUsed >= MAX_HINTS) return;
  const target = game.target;
  if (!game.hintData) {
    setBusy(true);
    setStatus("Thinking of a hint…");
    try {
      game.hintData = await getHintData(target);
    } catch (error) {
      setStatus("Couldn't get a hint. Try again.", "error");
      return;
    } finally {
      setBusy(false);
    }
    // The round may have ended while the model was thinking.
    if (game.target !== target) return;
  }

  const { meaning, clues } = game.hintData;
  const unused = clues.filter((clue) => !game.clues.includes(clue));
  let text;
  if (game.hintsUsed === 0) {
    text = `Means: ${meaning}`;
  } else if (unused.length > 0) {
    const clue = unused[(game.hintsUsed - 1) % unused.length];
    const words = clue.split(" ").length;
    text = `Try a clue starting with “${clue.slice(0, 2)}…” (${words > 1 ? `${words} words` : `${clue.length} letters`})`;
  } else {
    text = "No more hints for this word. Try skipping.";
  }
  game.hintsUsed += 1;

  const item = document.createElement("span");
  item.textContent = text;
  hintEl.append(item);
  hintEl.hidden = false;
  setStatus(game.hintsUsed >= MAX_HINTS ? "That's the last hint for this word." : "");
  setBusy(false);
}

async function getHintData(target) {
  const prompt = [
    `The secret word in a word game is "${target}".`,
    `Write a short definition (under 12 words) that does not use the word "${target}" or any form of it.`,
    `Then give 4 different short clues (one or two words each) that would help for "${target}" without containing it.`,
    'Respond with only JSON like {"meaning": "...", "clues": ["...", "...", "...", "..."]}.',
  ].join(" ");
  const text = await askGuesser(prompt, 0.3, { json: true });
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Unreadable hint");
  const data = JSON.parse(match[0]);
  // Blank out the secret word if the model used it anyway.
  const meaning = String(data.meaning ?? "").replace(new RegExp(target.replace(/[^a-z]/gi, ""), "gi"), "___").trim();
  const clues = (Array.isArray(data.clues) ? data.clues : [])
    .map((clue) => String(clue).toLowerCase().trim())
    .filter((clue) => /^[a-z][a-z -]{2,}$/.test(clue) && clue.split(" ").length <= 3 && !revealsTarget(clue));
  if (!meaning && clues.length === 0) throw new Error("Empty hint");
  return { meaning: meaning || "(no definition found)", clues };
}

function setPlayersOpen(open) {
  sidePanel.classList.toggle("open", open);
  playersToggle.setAttribute("aria-expanded", String(open));
}

function setBusy(isBusy) {
  game.busy = isBusy;
  const disabled = isBusy || !game.active || game.paused;
  clueInput.disabled = disabled;
  clueButton.disabled = disabled;
  skipButton.disabled = disabled;
  hintButton.disabled = disabled || game.hintsUsed >= MAX_HINTS;
  board.classList.toggle("thinking", isBusy);
  if (!disabled) clueInput.focus();
}

function setStatus(message, kind = "info") {
  statusMessage.textContent = message;
  statusMessage.dataset.kind = kind;
}

function renderTimer() {
  timerEl.textContent = `:${String(Math.max(0, game.timeLeft)).padStart(2, "0")}`;
  timerEl.classList.toggle("low", game.timeLeft <= 10);
}

function savePlayer(playing) {
  return playersCollection.doc(currentUser.uid).set({
    name: game.playerName,
    score: game.score,
    bestScore: Math.max(game.bestScore, game.score),
    playing,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
  }).catch((error) => console.warn("Couldn't save player", error));
}

function recordRound(solved, points) {
  return roundsCollection.add({
    uid: currentUser.uid,
    playerName: game.playerName,
    target: game.target,
    clues: game.clues.slice(0, MAX_CLUES),
    solved,
    points,
    resolution: game.roundHeat,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  }).catch((error) => console.warn("Couldn't record round", error));
}

function listenToLeaderboard() {
  playersCollection.orderBy("bestScore", "desc").limit(12).onSnapshot((snapshot) => {
    if (snapshot.empty) {
      leaderboard.replaceChildren(mutedItem("No players yet."));
      return;
    }
    assignNameColors(snapshot.docs);
    renderRoundFeed();
    leaderboard.replaceChildren(...snapshot.docs.map((doc) => {
      const player = doc.data();
      const item = document.createElement("li");
      const name = nameLabel(player.name, doc.id);
      const live = player.playing && Date.now() - (player.updatedAt?.toMillis() ?? 0) < LIVE_WINDOW_MS;
      if (live) name.classList.add("live");
      if (doc.id === currentUser?.uid) name.classList.add("you");
      const score = document.createElement("span");
      score.className = "muted";
      score.textContent = live ? `${player.score} now · best ${player.bestScore}` : `best ${player.bestScore}`;
      item.append(name, score);
      return item;
    }));
  }, (error) => leaderboard.replaceChildren(mutedItem(`Couldn't load players: ${error.message}`)));
}

function listenToRoundFeed() {
  roundsCollection.orderBy("createdAt", "desc").limit(10).onSnapshot((snapshot) => {
    latestRounds = snapshot.docs.map((doc) => doc.data());
    renderRoundFeed();
  }, (error) => roundFeed.replaceChildren(mutedItem(`Couldn't load rounds: ${error.message}`)));
}

function renderRoundFeed() {
  if (latestRounds.length === 0) {
    roundFeed.replaceChildren(mutedItem("No rounds yet."));
    return;
  }
  roundFeed.replaceChildren(...latestRounds.map((round) => {
    const item = document.createElement("li");
    const headline = document.createElement("strong");
    headline.append(
      nameLabel(round.playerName, round.uid),
      round.solved ? ` got “${round.target}” (+${round.points})` : ` missed “${round.target}”`,
    );
    const clues = document.createElement("span");
    clues.className = "muted";
    clues.textContent = round.clues.length ? round.clues.join(" → ") : "no clues";
    item.append(headline, clues);
    if (round.solved) item.classList.add("solved");
    return item;
  }));
}

function assignNameColors(playerDocs) {
  const byName = new Map();
  for (const doc of playerDocs) {
    const key = doc.data().name.toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), doc.id]);
  }
  nameColors.clear();
  for (const uids of byName.values()) {
    if (uids.length < 2) continue;
    [...uids].sort().forEach((uid, index) => nameColors.set(uid, index % 4));
  }
}

function nameLabel(name, uid) {
  const label = document.createElement("span");
  label.textContent = name;
  if (nameColors.has(uid)) {
    label.classList.add("shared-name");
    label.dataset.clue = String(nameColors.get(uid));
  }
  return label;
}

// Must match firestore.rules, which checks the name against the Google account's first name.
function firstName(user) {
  return (user.displayName ?? "").split(" ")[0] || "Player";
}

function mutedItem(text) {
  const item = document.createElement("li");
  item.className = "muted";
  item.textContent = text;
  return item;
}



// ---------- Tutorial ----------
// Each step points at a real part of the screen. `target` finds the element to highlight.

const TUTORIAL_STEPS = [
  {
    target: () => targetWordEl.closest(".hud-card"),
    title: "This is your secret word",
    text: () => `Your word is “${game.target}”. Your goal: get the machine to say it, without saying it yourself (or translating it).`,
  },
  {
    target: () => document.querySelector(".clue-row"),
    title: "Give a clue",
    text: () => `Type a short clue and press Enter. Describe what it looks like, what it does, or where you'd find it. For “${game.target}” you can't use “${game.target}” or any word containing it. Stuck? Press Hint.`,
  },
  {
    target: () => document.querySelector(".rings span:nth-child(2)"),
    round: true,
    title: "Watch where the guesses land",
    text: () => "The machine's guesses appear here. Closer to the center means closer in meaning to your word. If they're far out, try a new angle with your next clue.",
  },
  {
    target: () => document.querySelector(".resolution-row"),
    title: "Pick a resolution",
    text: () => "Low resolution: a few careful guesses, harder, but up to ×3 points. High resolution: lots of wild guesses, easier, ×1.",
  },
  {
    target: () => document.querySelector(".worth-card"),
    title: "See what the word is worth",
    text: () => "This is what you'll score if your next clue gets the word. Each extra clue costs a point. Stuck? Skip to a new word (0 points).",
  },
  {
    target: () => timerEl.closest(".hud-card"),
    title: "Beat the clock",
    text: () => "You have 90 seconds for as many words as you can. The clock pauses while the machine is thinking. Replay this anytime from the Menu.",
    next: "Start the clock",
  },
];
let tutorialIndex = 0;

function tutorialSeen() {
  try {
    return localStorage.getItem(TUTORIAL_SEEN_KEY) === "yes";
  } catch {
    return false;
  }
}

function openTutorial() {
  game.paused = true;
  setBusy(game.busy);
  setPlayersOpen(false);
  setRoundsOpen(false);
  tutorial.hidden = false;
  showTutorialStep(0);
}

function closeTutorial() {
  tutorial.hidden = true;
  game.paused = false;
  try {
    localStorage.setItem(TUTORIAL_SEEN_KEY, "yes");
  } catch {
    // Private windows can block storage; the tutorial just shows again next time.
  }
  setBusy(game.busy);
}

function showTutorialStep(index) {
  tutorialIndex = Math.max(0, Math.min(index, TUTORIAL_STEPS.length - 1));
  const step = TUTORIAL_STEPS[tutorialIndex];
  tutorialStep.textContent = `${tutorialIndex + 1} of ${TUTORIAL_STEPS.length}`;
  tutorialTitle.textContent = step.title;
  tutorialText.textContent = step.text();
  tutorialBack.disabled = tutorialIndex === 0;
  tutorialNext.textContent = step.next ?? "Next";

  // Cut a hole in the dimmed screen around the target.
  const pad = 8;
  const rect = step.target().getBoundingClientRect();
  Object.assign(tutorialSpotlight.style, {
    top: `${rect.top - pad}px`,
    left: `${rect.left - pad}px`,
    width: `${rect.width + pad * 2}px`,
    height: `${rect.height + pad * 2}px`,
    borderRadius: step.round ? "50%" : "",
  });

  // Put the card below the target if it fits, otherwise above, then to the right,
  // and as a last resort over the middle of it.
  const card = tutorialCard.getBoundingClientRect();
  const gap = 16;
  const centeredLeft = rect.left + rect.width / 2 - card.width / 2;
  let top = rect.top + rect.height / 2 - card.height / 2;
  let left = centeredLeft;
  if (rect.bottom + pad + gap + card.height < innerHeight) top = rect.bottom + pad + gap;
  else if (rect.top - pad - gap - card.height > 0) top = rect.top - pad - gap - card.height;
  else if (rect.right + pad + gap + card.width < innerWidth) left = rect.right + pad + gap;
  left = Math.min(Math.max(left, gap), innerWidth - card.width - gap);
  tutorialCard.style.top = `${Math.min(Math.max(gap, top), innerHeight - card.height - gap)}px`;
  tutorialCard.style.left = `${left}px`;
  tutorialNext.focus();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
