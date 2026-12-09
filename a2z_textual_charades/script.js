// Cloud models, reached through the ITP Replicate proxy. Used when the faster options below aren't available.
const REPLICATE_PROXY_URL = "https://itp-ima-replicate-proxy.web.app/api/create_n_get";
const GUESSER_MODEL = "openai/gpt-4o-mini";
const EMBEDDING_MODEL = "beautyyuyanli/multilingual-e5-large:a06276a89f1a902d5fc225a9ca32b6e8e6292b7f3b136518878da97c458e2bad";
// ---------- Playtest options ----------
// Change these here, or override them in the address bar without editing code:
//   (no guesser option)     the fastest that works: Ollama on this computer, else SmolLM2 in the browser
//                           once downloaded (laptops with WebGPU), else the cloud model
//   ?guesser=ollama         Ollama on this computer, else the cloud (never downloads SmolLM2)
//   ?guesser=browser        SmolLM2 in the browser even when Ollama is running
//   ?guesser=cloud          always use the cloud model
//   ?model=gemma4:e2b       use a different Ollama model (any name from `ollama list`)
//   ?tutorial=always        show the tutorial every time a game starts
//   ?tutorial=once          show it only the first time (remembered in the browser; the default)
const options = new URLSearchParams(location.search);
// gemma4:latest solved 7–8 of 10 test rounds (~1.2s per guess); gemma4:e2b is faster (~0.6s) but solved 4–7.
const LOCAL_GUESSER_MODEL = options.get("model") ?? "gemma4:latest";
// Playtesters said the instructions weren't needed, so the tour only shows on a first game.
const ALWAYS_SHOW_TUTORIAL = options.get("tutorial") === "always";
// The "Clock" choice (one clock for the game, or a clock for each word) is hidden on the start screen for now.
// Set to true to bring it back.
const SHOW_CLOCK_CHOICE = false;
document.querySelector("#clock-choice").hidden = !SHOW_CLOCK_CHOICE;

const GUESSER_CHOICE = ["browser", "ollama", "cloud"].includes(options.get("guesser")) ? options.get("guesser") : "auto";
// The guesser in the browser: SmolLM2-1.7B on WebGPU, the same setup as the A2Z "Ask the Syllabus"
// example (https://editor.p5js.org/a2zitp/sketches/nv8ipwrM1). While it downloads, clues use the cloud.
// It answers in about 1s against about 2.4s for the cloud model, but guesses worse: on 15 hard clue sets
// (5 guesses each) it solved 5 against 14 for gemma4 on Ollama; on 15 easier ones, 12 against 15.
// SmolLM3-3B (2.1GB) solved 6 and Gemma 4 E2B in the browser (3.3GB, slow to load) solved 8.
// Phones skip it: a 1.1GB download is too much there.
const ON_PHONE = matchMedia("(pointer: coarse)").matches;
const BROWSER_GUESSER_MODEL = "HuggingFaceTB/SmolLM2-1.7B-Instruct";
// Fast path 1: if Ollama is running on this computer, the guesser runs locally (faster than the cloud).
const OLLAMA_URL = "http://localhost:11434";
// Fast path 2: embeddings run inside the browser with Transformers.js (~23MB download once, then milliseconds).
const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
const BROWSER_EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const MAX_CLUES = 8;
const WORDS = window.CHARADES_WORDS;
const CATEGORIES = window.CHARADES_CATEGORIES;

// ---------- Game settings (picked on the start screen, remembered in this browser) ----------
// Difficulty replaced the 1–10 "resolution" slider after playtesting: nobody moved the slider and
// "resolution" was confusing. Each level still maps to a resolution number, because that's what
// sets the guess count and temperature and what the saved rounds store.
const DIFFICULTIES = {
  easy: { label: "Easy", resolution: 9, multiplier: 1 },
  medium: { label: "Medium", resolution: 5, multiplier: 2 },
  hard: { label: "Hard", resolution: 1, multiplier: 3 },
};
// "total": one clock for the whole game. "per-word": every word gets its own clock, for WORDS_PER_GAME words.
const TIME_CHOICES = { total: [60, 90, 120], "per-word": [20, 30, 45] };
const WORDS_PER_GAME = 10;
const SETTINGS_KEY = "charades-settings";
const settings = loadSettings();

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
const difficultyNote = document.querySelector("#difficulty-note");
const categoryChoices = document.querySelector("#category-choices");
const timeChoices = document.querySelector("#time-choices");
const modeNote = document.querySelector("#mode-note");
const timerLabel = document.querySelector("#timer-label");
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
  timeLeft: 0,
  // Words shown this game (counts toward WORDS_PER_GAME in "a clock for each word" mode).
  wordsPlayed: 0,
  // True once this word's round is saved (solved, skipped or timed out), so it isn't saved twice.
  recorded: false,
  // Every word this game, for the recap on the game-over card.
  history: [],
  round: null,
  timerId: null,
  active: false,
  busy: false,
  target: "",
  clues: [],
  guesses: new Map(),
  usedTargets: new Set(),
  // Easiest resolution used for a clue on this word; it sets the word's point multiplier.
  roundHeat: 0,
  // Hint text for this word (fetched on the first Hint press) and how many hints were shown.
  hintData: null,
  hintsUsed: 0,
  paused: false,
};

// Which engine each job uses: "browser"/"local" when the fast path works, "cloud" otherwise.
// smol: the in-browser guesser's download ("off", "loading", "ready" or "failed").
const engines = { guesser: "checking", embeddings: "loading", progress: 0, ollama: false, smol: "off", smolProgress: 0 };
let generatorQueue = Promise.resolve();
// With ?guesser=browser SmolLM2 starts downloading right away; by default only once Ollama isn't found (detectOllama).
let generatorReady = GUESSER_CHOICE === "browser" ? loadBrowserGuesser() : Promise.resolve(null);
const embeddingCache = new Map();
let embedQueue = Promise.resolve();
const embedderReady = loadBrowserEmbedder();
// The clue lens needs every game word embedded; that happens quietly once the browser model is ready.
const lensReady = embedderReady.then((extractor) => (extractor ? embedWordList() : false)).catch(() => false);
detectOllama();

renderSetup();
updateDifficultyNote();
listenToLeaderboard();
listenToRoundFeed();

auth.onAuthStateChanged(async (user) => {
  currentUser = user;
  signedOutSection.hidden = Boolean(user);
  signedInSection.hidden = !user;
  // "Playing as …" already says who's signed in.
  authStatus.textContent = "";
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
  if (ALWAYS_SHOW_TUTORIAL || !tutorialSeen()) openTutorial();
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

// Start-screen choices save as soon as they change.
startForm.addEventListener("change", (event) => {
  const { name, value } = event.target;
  if (name === "category") settings.category = value;
  if (name === "seconds") settings.seconds = Number(value);
  if (name === "start-difficulty") settings.difficulty = value;
  if (name === "mode") {
    settings.mode = value;
    settings.seconds = TIME_CHOICES[value][1];
    renderTimeChoices();
  }
  saveSettings();
  renderModeNote();
  renderWorth();
});

// The difficulty buttons under the clue box can change mid-game.
document.querySelector("#difficulty-choices").addEventListener("change", (event) => {
  settings.difficulty = event.target.value;
  saveSettings();
  renderWorth();
  if (!clueInput.disabled) clueInput.focus();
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
  game.round.outcome = "skipped";
  await recordRound(false, 0);
  setStatus(`Skipped. The word was “${game.target}”.`);
  advance();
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
    const resolution = DIFFICULTIES[settings.difficulty].resolution;
    // The browser runs one model call at a time, so translating would double SmolLM2's wait (about 1s → 2s).
    // There the translation check is skipped; typing the word itself is still caught by validateClue.
    const translation = engines.guesser === "browser" ? Promise.resolve(clue) : translateToEnglish(clue);
    const [englishClue, guesses] = await Promise.all([translation, getGuesses(game.clues, resolution)]);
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
    showLens(game.clues.length - 1, Boolean(hit));
    // For the recap: how close this clue is to the secret word (measured now, shown at the end).
    game.round.clues.push({ text: clue, match: measureClue(clue, game.target, [...game.guesses.keys()]) });
    if (hit) {
      await solveRound(hit);
      return;
    }

    const closest = freshGuesses.reduce((best, word) => (game.guesses.get(word).similarity > game.guesses.get(best).similarity ? word : best));
    const next = roundWorth(game.clues.length + 1, Math.max(game.roundHeat, resolution));
    // Playtesters kept giving clues on words that weren't working, so after 3 misses Skip gets a nudge.
    const stuck = game.clues.length >= 3;
    skipButton.classList.toggle("nudge", stuck);
    setStatus(`Closest guess: “${closest}”. ${game.clues.length >= MAX_CLUES ? "Out of clues: skip to a new word." : `Give another clue — it's now worth ${next.points}.${stuck ? " Stuck? Skipping is free." : ""}`}`);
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
  game.wordsPlayed = 0;
  game.history = [];
  game.timeLeft = settings.seconds;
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
  if (game.timeLeft > 0) return;
  if (settings.mode === "per-word") wordTimeUp();
  else endGame();
}

// "A clock for each word": when a word's clock runs out, it counts as missed and the next word comes.
async function wordTimeUp() {
  setBusy(true);
  game.round.outcome = "timed out";
  await recordRound(false, 0);
  setStatus(`Time's up for “${game.target}”.`);
  setBusy(false);
  advance();
}

// Moves to the next word, or ends the game after the last word in "a clock for each word" mode.
function advance() {
  if (!game.active) return;
  if (settings.mode === "per-word" && game.wordsPlayed >= WORDS_PER_GAME) endGame();
  else nextRound();
}

async function endGame() {
  clearInterval(game.timerId);
  game.active = false;
  setBusy(false);
  if (game.clues.length > 0 && !game.recorded) await recordRound(false, 0);
  game.bestScore = Math.max(game.bestScore, game.score);
  savePlayer(false);
  finalScore.textContent = `${game.score} ${game.score === 1 ? "point" : "points"}`;
  renderRecap();
  finalDetail.textContent = settings.mode === "per-word"
    ? `You got the machine to say ${game.wordsSolved} of ${game.wordsPlayed} words.`
    : `You got the machine to say ${game.wordsSolved} ${game.wordsSolved === 1 ? "word" : "words"}. The last word was “${game.target}”.`;
  gameOver.hidden = false;
}

function nextRound() {
  // Pick from the chosen category; once every word in it was played, its words come back.
  const pool = settings.category === "all" ? WORDS : CATEGORIES[settings.category].words;
  let remaining = pool.filter((word) => !game.usedTargets.has(word));
  if (remaining.length === 0) {
    pool.forEach((word) => game.usedTargets.delete(word));
    remaining = [...pool];
  }
  game.target = remaining[Math.floor(Math.random() * remaining.length)];
  game.usedTargets.add(game.target);
  game.wordsPlayed += 1;
  game.round = { target: game.target, clues: [], outcome: "unfinished", points: 0, guess: "" };
  game.history.push(game.round);
  game.recorded = false;
  if (settings.mode === "per-word") game.timeLeft = settings.seconds;
  renderTimer();
  skipButton.classList.remove("nudge");
  // A playtester wasn't sure what to type, so each word starts with an idea for a first clue.
  clueInput.placeholder = STARTER_IDEAS[Math.floor(Math.random() * STARTER_IDEAS.length)];
  game.clues = [];
  game.roundHeat = 0;
  game.hintData = null;
  game.hintsUsed = 0;
  hintEl.hidden = true;
  hintEl.replaceChildren();
  game.guesses.clear();
  clueTrail.replaceChildren();
  lensLine.hidden = true;
  lensRequest += 1;
  // The lens keeps showing the last word until the first clue of this one.
  if (!lensSection.hidden && !lensTitle.textContent.startsWith("Last word")) lensTitle.textContent = `Last word · ${lensTitle.textContent}`;
  board.querySelectorAll(".guess").forEach((element) => element.remove());
  targetWordEl.textContent = game.target;
  targetMarker.textContent = game.target;
  targetMarker.classList.remove("solved");
  renderWorth();
  clueInput.focus();
}

async function solveRound(word) {
  const { cluePoints, multiplier, points } = roundWorth(game.clues.length, game.roundHeat);
  Object.assign(game.round, { outcome: "solved", points, guess: word });
  game.score += points;
  game.wordsSolved += 1;
  scoreEl.textContent = String(game.score);
  targetMarker.classList.add("solved");
  showPointsPop(points);
  setStatus(`Got it! The machine said “${word}” after ${game.clues.length} ${game.clues.length === 1 ? "clue" : "clues"}. +${points} (${cluePoints} for clues × ${multiplier} for ${difficultyFor(game.roundHeat).label})`, "success");
  await Promise.all([recordRound(true, points), savePlayer(true)]);
  await wait(1400);
  advance();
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
  const text = await askGuesser(prompt, 0, { maxTokens: 24 });
  return text.trim().toLowerCase().replace(/^["']|["'.]$/g, "");
}

async function getGuesses(clues, resolution) {
  const count = guessCount(resolution);
  const prompt = [
    "You are the guesser in a game of charades played with words.",
    "The other player is describing one secret word (usually a common noun, like an animal, object, place or job) without saying it.",
    `Their clues so far, in order: ${clues.map((clue) => `"${clue}"`).join(", ")}.`,
    // Without these two lines small models tend to list synonyms of the clue ("tuxedo" -> suit, formal).
    "The clues describe the secret word; they are not the answer and the answer is not a synonym of them.",
    "Think about which single thing all the clues point to together.",
    `Give ${count} different single-word guesses for the secret word, most likely first.`,
    "Respond with only a JSON array of lowercase words.",
  ].join(" ");
  const text = await askGuesser(prompt, guessTemperature(resolution), { maxTokens: count * 8 + 16 });
  const clueWords = new Set(clues.flatMap((clue) => clue.split(/[^a-z]+/)));
  const words = readWordList(text)
    .map((word) => word.toLowerCase().trim())
    .filter((word) => /^[a-z][a-z-]*$/.test(word) && !clueWords.has(word));
  if (words.length === 0) throw new Error("The guesser's answer couldn't be read. Try again.");
  return [...new Set(words)].slice(0, count);
}

// Reads the guesses out of the model's answer. Asked for ["cat", "dog"], models also answer
// [{"word": "cat"}, …], a cut-off array, or a plain "cat, dog" list.
function readWordList(text) {
  const match = text.match(/\[[\s\S]*\]/);
  if (match) {
    try {
      return JSON.parse(match[0]).map((item) => String(typeof item === "object" && item ? Object.values(item)[0] : item));
    } catch {
      // Fall through to reading the words directly.
    }
  }
  return text.replace(/\b(json|word)\b/gi, " ").match(/[a-z][a-z-]*/gi) ?? [];
}

// Sends a prompt to SmolLM2 in the browser when it's ready, else to Ollama, else to the cloud model.
// If a fast path stops answering mid-game, the next one takes over for the rest of the visit.
async function askGuesser(prompt, temperature, { json = false, maxTokens = 160 } = {}) {
  if (engines.guesser === "browser") {
    try {
      const generator = await generatorReady;
      // One generation at a time (the clue check and the guesses would otherwise overlap on the GPU).
      const run = generatorQueue.then(() => generator([{ role: "user", content: prompt }], {
        max_new_tokens: maxTokens,
        do_sample: temperature > 0,
        ...(temperature > 0 ? { temperature } : {}),
      }));
      generatorQueue = run.catch(() => {});
      const output = await run;
      return output[0].generated_text.at(-1).content ?? "";
    } catch (error) {
      console.warn("Browser guesser failed, switching away from it", error);
      engines.smol = "failed";
      chooseGuesser();
    }
  }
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
      engines.ollama = false;
      chooseGuesser();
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
      // One model call at a time: the clue lens embeds the word list in the background during play.
      const run = embedQueue.then(() => extractor(missing, { pooling: "mean", normalize: true }));
      embedQueue = run.catch(() => {});
      vectors = (await run).tolist();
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

// Checks for Ollama on this computer. Ollama only answers pages it allows (localhost by default, or
// origins added to OLLAMA_ORIGINS), so for most visitors the check fails quietly.
async function detectOllama() {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(1500) });
    const { models = [] } = await response.json();
    // "gemma4" and "gemma4:latest" are the same model in Ollama.
    const wanted = LOCAL_GUESSER_MODEL.includes(":") ? LOCAL_GUESSER_MODEL : `${LOCAL_GUESSER_MODEL}:latest`;
    if (!models.some((model) => model.name === wanted)) throw new Error(`${LOCAL_GUESSER_MODEL} isn't installed`);
    engines.ollama = true;
    // Loading the model takes a few seconds the first time, so do it now instead of on the first clue.
    fetch(`${OLLAMA_URL}/api/generate`, { method: "POST", body: JSON.stringify({ model: LOCAL_GUESSER_MODEL, keep_alive: "30m" }) }).catch(() => {});
  } catch {
    engines.ollama = false;
  }
  // No Ollama here (most visitors): download SmolLM2, which answers faster than the cloud.
  if (!engines.ollama && GUESSER_CHOICE === "auto" && !ON_PHONE) generatorReady = loadBrowserGuesser();
  chooseGuesser();
}

// Picks the fastest guesser that's ready: Ollama, else SmolLM2 in the browser, else the cloud.
function chooseGuesser() {
  if (GUESSER_CHOICE === "cloud") engines.guesser = "cloud";
  else if (GUESSER_CHOICE === "browser" && engines.smol === "ready") engines.guesser = "browser";
  else if (engines.ollama) engines.guesser = "local";
  else if (engines.smol === "ready") engines.guesser = "browser";
  else engines.guesser = "cloud";
  renderEngineStatus();
}

// Downloads SmolLM2 into the browser (cached after the first visit). Needs WebGPU;
// without it this resolves to null and the game keeps using Ollama or the cloud.
async function loadBrowserGuesser() {
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw new Error("No WebGPU in this browser");
    engines.smol = "loading";
    renderEngineStatus();
    const { pipeline } = await import(TRANSFORMERS_URL);
    const generator = await pipeline("text-generation", BROWSER_GUESSER_MODEL, {
      device: "webgpu",
      dtype: "q4f16",
      progress_callback: (event) => {
        if (event.status !== "progress_total") return;
        engines.smolProgress = event.progress / 100;
        renderEngineStatus();
      },
    });
    engines.smol = "ready";
    chooseGuesser();
    return generator;
  } catch (error) {
    console.warn("Browser guesser unavailable", error);
    engines.smol = "failed";
    chooseGuesser();
    return null;
  }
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
  let guesser = {
    checking: "checking for a local model…",
    browser: "SmolLM2-1.7B in your browser",
    local: `${LOCAL_GUESSER_MODEL} on this computer`,
    cloud: "gpt-4o-mini online",
  }[engines.guesser];
  // Short on purpose: playtesters found the start screen wordy. The closeness map only shows while it loads.
  if (engines.smol === "loading") guesser += ` · a faster one is downloading (${Math.round(engines.smolProgress * 100)}%)`;
  const map = engines.embeddings === "loading" ? ` · map loading (${Math.round(engines.progress * 100)}%)` : "";
  engineStatusEls.forEach((element) => {
    element.textContent = `Guesser: ${guesser}${map}`;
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

// Desktop: the board fills the space between the HUD and the clue form, so the secret word is never
// hidden behind the form on a short window. Phones keep the full-screen board.
const hudEl = document.querySelector(".hud");
function fitBoard() {
  if (innerWidth <= 860) {
    board.style.top = board.style.bottom = "";
  } else {
    board.style.top = `${Math.round(hudEl.getBoundingClientRect().bottom + 8)}px`;
    board.style.bottom = `${Math.round(innerHeight - clueForm.getBoundingClientRect().top + 8)}px`;
  }
  if (game.guesses.size > 0) layoutGuesses(DIFFICULTIES[settings.difficulty].resolution);
}
new ResizeObserver(fitBoard).observe(clueForm);
window.addEventListener("resize", fitBoard);

function layoutGuesses(resolution) {
  // The secret word itself is shown by the center marker, so it never gets its own label.
  const guesses = [...game.guesses].filter(([word]) => !sameWord(word, game.target));
  if (guesses.length === 0) return;
  const similarities = guesses.map(([, guess]) => guess.similarity);
  const min = Math.min(...similarities);
  const max = Math.max(...similarities);
  const spread = 0.45 + resolution * 0.055;
  // Radius 1 is the outer ring. Width and height scale separately, so a wide, short board spreads guesses sideways.
  boardScale = { x: board.clientWidth * 0.46, y: board.clientHeight * 0.46 };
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
    const radius = 0.24 + (1 - closeness + guess.jitter) * 0.76 * spread;
    guess.angle ??= findOpenAngle(radius, element, placed);
    const box = labelBox(guess.angle, radius, element);
    placed.push(box);
    element.style.transform = `translate(calc(-50% + ${box.x}px), calc(-50% + ${box.y}px))`;
    element.style.fontSize = `${0.8 + closeness * 0.7}rem`;
    element.title = `meaning match ${guess.similarity.toFixed(2)} (1 = same meaning)`;
    // The closest guess so far gets underlined, matching the "Closest guess" line under the clue box.
    element.classList.toggle("closest", guess.similarity === max);
  }
}

let boardScale = { x: 1, y: 1 };

function labelBox(angle, radius, element) {
  return {
    x: Math.cos(angle) * radius * boardScale.x,
    y: Math.sin(angle) * radius * boardScale.y,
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

// Which difficulty a saved resolution number belongs to.
function difficultyFor(resolution) {
  return Object.values(DIFFICULTIES).find((level) => level.resolution === resolution) ?? DIFFICULTIES.easy;
}

// Harder pays more: Easy ×1, Medium ×2, Hard ×3.
function heatMultiplier(resolution) {
  return difficultyFor(resolution).multiplier;
}

// Points for solving a word: 5 for the first clue, 1 less for each extra clue (never below 1),
// times the multiplier of the easiest difficulty used on that word.
function roundWorth(cluesUsed, heat) {
  const cluePoints = Math.max(1, 6 - cluesUsed);
  const multiplier = heatMultiplier(heat);
  return { cluePoints, multiplier, points: Math.round(cluePoints * multiplier) };
}

// "Worth" shows what the word pays if the next clue gets it, at the current difficulty.
function renderWorth() {
  updateDifficultyNote();
  if (!game.target) return;
  if (game.clues.length >= MAX_CLUES) {
    worthEl.textContent = "0";
    worthDetail.textContent = "out of clues";
    return;
  }
  const heat = Math.max(game.roundHeat, DIFFICULTIES[settings.difficulty].resolution);
  const { cluePoints, multiplier, points } = roundWorth(game.clues.length + 1, heat);
  worthEl.textContent = String(points);
  worthDetail.textContent = `${cluePoints} × ${multiplier}`;
}

function showPointsPop(points) {
  pointsPop.textContent = `+${points}`;
  pointsPop.classList.remove("show");
  void pointsPop.offsetWidth; // restarts the animation
  pointsPop.classList.add("show");
}

function updateDifficultyNote() {
  const level = DIFFICULTIES[settings.difficulty];
  document.querySelectorAll('input[name="difficulty"]').forEach((input) => {
    input.checked = input.value === settings.difficulty;
  });
  const easier = game.roundHeat > level.resolution ? difficultyFor(game.roundHeat) : null;
  const locked = easier ? ` · this word stays ×${easier.multiplier} (you used ${easier.label} on it)` : "";
  difficultyNote.textContent = `${guessCount(level.resolution)} guesses per clue${locked}`;
}

// ---------- Start-screen settings ----------

function loadSettings() {
  const defaults = { category: "all", mode: "total", seconds: 90, difficulty: "medium" };
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)) ?? {};
  } catch {
    // Private windows can block storage; the defaults are used.
  }
  // While the clock choice is hidden, every game uses one clock (even if this browser saved "a clock for each word").
  const mode = SHOW_CLOCK_CHOICE && saved.mode in TIME_CHOICES ? saved.mode : defaults.mode;
  return {
    category: saved.category === "all" || saved.category in CATEGORIES ? saved.category : defaults.category,
    mode,
    seconds: TIME_CHOICES[mode].includes(saved.seconds) ? saved.seconds : TIME_CHOICES[mode][1],
    difficulty: saved.difficulty in DIFFICULTIES ? saved.difficulty : defaults.difficulty,
  };
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Settings just reset next visit.
  }
}

function renderSetup() {
  const categories = [["all", "All"], ...Object.entries(CATEGORIES).map(([key, category]) => [key, category.label])];
  categoryChoices.replaceChildren(...categories.map(([value, text]) => choice("category", value, text, value === settings.category)));
  startForm.querySelectorAll('input[name="mode"]').forEach((input) => {
    input.checked = input.value === settings.mode;
  });
  startForm.querySelectorAll('input[name="start-difficulty"]').forEach((input) => {
    input.checked = input.value === settings.difficulty;
  });
  renderTimeChoices();
  renderModeNote();
}

function renderTimeChoices() {
  const seconds = TIME_CHOICES[settings.mode];
  timeChoices.replaceChildren(...seconds.map((value) => choice("seconds", String(value), `${value} sec`, value === settings.seconds)));
}

function renderModeNote() {
  startForm.querySelectorAll('input[name="start-difficulty"]').forEach((input) => {
    input.checked = input.value === settings.difficulty;
  });
  // The buttons already say the time; per-word games also need the word count.
  modeNote.textContent = settings.mode === "per-word" ? `${WORDS_PER_GAME} words.` : "";
  modeNote.hidden = !modeNote.textContent;
}

// One pill-shaped radio button.
function choice(name, value, text, checked) {
  const label = document.createElement("label");
  const input = Object.assign(document.createElement("input"), { type: "radio", name, value, checked });
  const span = document.createElement("span");
  span.textContent = text;
  label.append(input, span);
  return label;
}

const STARTER_IDEAS = [
  "Try: what does it look like?",
  "Try: where would you find it?",
  "Try: what does it do?",
  "Try: what is it made of?",
  "Try: who uses it?",
  "Try: how does it feel or sound?",
];

function addClueToTrail(clue) {
  clueInput.placeholder = "Add another clue…";
  const item = document.createElement("li");
  const index = game.clues.length - 1;
  item.textContent = clue;
  item.dataset.clue = String(index % 4);
  // Clicking a clue shows its nearest words in the clue lens.
  item.title = "Show the words closest to this clue";
  item.addEventListener("click", () => showLens(index, false));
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

// ---------- Clue lens ----------
// Shows a clue's neighborhood in embedding space: every game word (plus this round's guesses)
// ranked by similarity to the clue, with the secret word highlighted at its rank.
// So for "meow" you can see "cat" sitting at the top of meow's list of similar words.
// This is the embedding model's view; the guesses themselves still come from the language model.

const lensSection = document.querySelector("#lens");
const lensTitle = document.querySelector("#lens-title");
const lensList = document.querySelector("#lens-list");
const lensLine = document.querySelector("#lens-line");
const LENS_ROWS = 8;
let lensRequest = 0;

// Embeds the word list in small batches so clues never wait long behind it.
async function embedWordList() {
  for (let start = 0; start < WORDS.length; start += 40) {
    await getEmbeddings(WORDS.slice(start, start + 40));
  }
  return true;
}

async function showLens(index, solved) {
  const request = ++lensRequest;
  const clue = game.clues[index];
  const target = game.target;
  if (!clue || !(await lensReady)) return;

  const { ranked, rank } = await rankClue(clue, target, [...game.guesses.keys()]);
  // A newer clue, or a new word, may have come in while this was computing.
  if (request !== lensRequest || game.target !== target) return;
  // Top rows, and the secret word's row at the end if it's further down.
  const rows = rank <= LENS_ROWS ? ranked.slice(0, LENS_ROWS) : [...ranked.slice(0, LENS_ROWS - 1), ranked[rank - 1]];

  lensTitle.textContent = solved && rank <= 3 ? `Why “${clue}” found “${target}”` : `Words closest to “${clue}”`;
  lensList.replaceChildren(...rows.map((entry) => lensRow(entry, ranked.indexOf(entry) + 1, entry.word === ranked[rank - 1].word, index)));
  lensSection.hidden = false;
  lensSection.dataset.clue = String(index % 4);
  lensLine.hidden = false;
  lensLine.dataset.clue = String(index % 4);
  // When the guesser gets a word the embedding ranks low, say why the two disagree.
  const anyway = solved && rank > 3 ? " The guesser got it anyway: it reads the whole clue, while this list compares words one by one." : "";
  lensLine.textContent = `In meaning, “${target}” is #${rank} of ${ranked.length} words closest to “${clue}”.${anyway}`;
  clueTrail.querySelectorAll("li").forEach((item, i) => item.classList.toggle("selected", i === index));
}

// Ranks every game word (plus extra words, like this round's guesses) by similarity to the clue,
// and finds where the secret word lands.
async function rankClue(clue, target, extraWords = []) {
  // The clue's own words are left out, so "big ears" doesn't list "ears" as its closest word.
  const clueWords = new Set(clue.split(/[^a-z]+/));
  const vocab = [...new Set([...WORDS, ...extraWords, target])].filter((word) => !clueWords.has(word));
  const [clueVector, ...vectors] = await getEmbeddings([clue, ...vocab]);
  const ranked = vocab
    .map((word, i) => ({ word, similarity: cosineSimilarity(clueVector, vectors[i]) }))
    .sort((a, b) => b.similarity - a.similarity);
  const rank = ranked.findIndex((entry) => sameWord(entry.word, target)) + 1;
  return { ranked, rank };
}

// How close one clue is to the secret word: similarity, plus its rank when the word list is ready.
async function measureClue(clue, target, extraWords) {
  try {
    if (await lensReady) {
      const { ranked, rank } = await rankClue(clue, target, extraWords);
      return { similarity: ranked[rank - 1].similarity, rank, total: ranked.length };
    }
    const [clueVector, targetVector] = await getEmbeddings([clue, target]);
    return { similarity: cosineSimilarity(clueVector, targetVector) };
  } catch {
    return null;
  }
}

// ---------- Recap (game-over card) ----------
// Every word this game: got it or not, points, and each clue's closeness to the word.

const recapList = document.querySelector("#recap");
const OUTCOME_TEXT = { solved: "Got it", skipped: "Skipped", "timed out": "Time ran out", unfinished: "Time's up" };

async function renderRecap() {
  // A word that was on screen when the game ended, with no clues yet, isn't worth listing.
  const rounds = game.history.filter((round) => round.outcome !== "unfinished" || round.clues.length > 0);
  recapList.hidden = rounds.length === 0;
  recapList.replaceChildren(...rounds.map(recapItem));
}

function recapItem(round) {
  const item = document.createElement("li");
  item.className = `recap-word ${round.outcome === "solved" ? "solved" : ""}`;
  const head = document.createElement("div");
  head.className = "recap-head";
  const word = document.createElement("strong");
  word.textContent = round.target;
  const result = document.createElement("span");
  result.textContent = round.outcome === "solved" ? `${OUTCOME_TEXT.solved} · +${round.points}` : OUTCOME_TEXT[round.outcome];
  head.append(word, result);
  item.append(head);

  const clues = document.createElement("ol");
  clues.className = "recap-clues";
  if (round.clues.length === 0) clues.append(Object.assign(document.createElement("li"), { className: "muted", textContent: "no clues" }));
  round.clues.forEach((clue, index) => {
    const row = document.createElement("li");
    row.dataset.clue = String(index % 4);
    const chip = document.createElement("span");
    chip.className = "recap-chip";
    chip.textContent = clue.text;
    const bar = document.createElement("span");
    bar.className = "recap-bar";
    const number = document.createElement("span");
    number.className = "recap-number";
    number.textContent = "…";
    row.append(chip, bar, number);
    clues.append(row);
    // The measurement may still be finishing for the last clue.
    clue.match.then((match) => {
      if (!match) {
        number.textContent = "—";
        return;
      }
      bar.style.setProperty("--fill", `${Math.max(0, Math.min(1, match.similarity)) * 100}%`);
      number.textContent = match.rank ? `#${match.rank} · ${match.similarity.toFixed(2)}` : match.similarity.toFixed(2);
      row.title = match.rank
        ? `“${round.target}” is #${match.rank} of ${match.total} words closest to “${clue.text}” (similarity ${match.similarity.toFixed(3)})`
        : `similarity ${match.similarity.toFixed(3)}`;
    });
  });
  item.append(clues);

  if (round.outcome === "solved") {
    const said = document.createElement("p");
    said.className = "recap-said muted";
    said.textContent = `The machine said “${round.guess}” after ${round.clues.length} ${round.clues.length === 1 ? "clue" : "clues"}.`;
    item.append(said);
  }
  return item;
}

function lensRow({ word, similarity }, rank, isTarget, clueIndex) {
  const item = document.createElement("li");
  if (isTarget) item.classList.add("target");
  if (rank > LENS_ROWS) item.classList.add("far");
  const number = document.createElement("span");
  number.className = "lens-rank";
  number.textContent = `#${rank}`;
  const label = document.createElement("span");
  label.className = "lens-word";
  label.textContent = word;
  // Words the machine guessed get the same colored square as on the board.
  const guess = game.guesses.get(word);
  if (guess) {
    label.dataset.clue = String(guess.clueIndex % 4);
    label.classList.add("guessed");
  }
  if (isTarget) {
    const tag = document.createElement("small");
    tag.textContent = "secret word";
    label.append(tag);
  }
  const value = document.createElement("span");
  value.className = "lens-value";
  value.textContent = similarity.toFixed(2);
  const bar = document.createElement("span");
  bar.className = "lens-bar";
  bar.style.setProperty("--fill", `${Math.max(0, Math.min(1, similarity)) * 100}%`);
  item.append(number, label, value, bar);
  item.title = clueIndex === undefined ? "" : `similarity to the clue: ${similarity.toFixed(3)}`;
  return item;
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
  const seconds = Math.max(0, game.timeLeft);
  timerEl.textContent = `${Math.floor(seconds / 60) || ""}:${String(seconds % 60).padStart(2, "0")}`;
  timerEl.classList.toggle("low", seconds <= (settings.mode === "per-word" ? 5 : 10));
  timerLabel.textContent = settings.mode === "per-word" ? `Word ${game.wordsPlayed} of ${WORDS_PER_GAME}` : "Time";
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
  game.recorded = true;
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
    text: () => "The machine's guesses appear here. Closer to the center means closer in meaning to your word. Each guess's colored square matches the clue that led to it. If they're far out, try a new angle.",
  },
  {
    target: () => document.querySelector(".difficulty-row"),
    title: "Pick a difficulty",
    text: () => "Hard: the machine only gets a few guesses per clue, but points are ×3. Easy: lots of guesses, ×1. You can switch anytime.",
  },
  {
    target: () => document.querySelector(".worth-card"),
    title: "See what the word is worth",
    text: () => "This is what you'll score if your next clue gets the word. Each extra clue costs a point. Stuck? Skip to a new word (0 points).",
  },
  {
    target: () => timerEl.closest(".hud-card"),
    title: "Beat the clock",
    text: () => (settings.mode === "per-word"
      ? `Each of your ${WORDS_PER_GAME} words gets ${settings.seconds} seconds.`
      : `You have ${settings.seconds} seconds for as many words as you can.`)
      + " The clock pauses while the machine is thinking. Replay this anytime from the Menu.",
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
