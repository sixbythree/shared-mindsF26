// Live visualizations for the "How it works" page.
// They use the same in-browser embedding model as the game, so every number shown here is real.

const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
const EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const SVG_NS = "http://www.w3.org/2000/svg";

const modelStatus = document.querySelector("#model-status");
const cache = new Map();
const extractorReady = loadExtractor();

// ---------- Model ----------

async function loadExtractor() {
  const { pipeline } = await import(TRANSFORMERS_URL);
  const files = new Map();
  const extractor = await pipeline("feature-extraction", EMBEDDING_MODEL, {
    dtype: "q8",
    progress_callback: (event) => {
      if (event.status !== "progress" || !event.total) return;
      files.set(event.file, event);
      const all = [...files.values()];
      const share = all.reduce((sum, file) => sum + file.loaded, 0) / all.reduce((sum, file) => sum + file.total, 0);
      modelStatus.textContent = `Loading the embedding model… ${Math.round(share * 100)}%`;
    },
  });
  modelStatus.textContent = `${EMBEDDING_MODEL.split("/")[1]} · running in your browser`;
  modelStatus.classList.add("ready");
  return extractor;
}

// Returns one embedding (384 numbers, length 1) per word, reusing ones already computed.
async function embed(words) {
  const extractor = await extractorReady;
  const missing = [...new Set(words.filter((word) => !cache.has(word)))];
  if (missing.length > 0) {
    const output = await extractor(missing, { pooling: "mean", normalize: true });
    output.tolist().forEach((vector, index) => cache.set(missing[index], vector));
  }
  return words.map((word) => cache.get(word));
}

// The vectors are normalized to length 1, so cosine similarity is just the dot product.
function similarity(a, b) {
  return a.reduce((sum, value, index) => sum + value * b[index], 0);
}

function cleanWord(text) {
  return text.trim().toLowerCase();
}

// ---------- 01 · Rules: points table and difficulty ----------

const guessCount = (resolution) => 3 + resolution * 2;
const guessTemperature = (resolution) => Math.round((0.2 + resolution * 0.12) * 100) / 100;
// Each difficulty is a resolution number under the hood (same as script.js): Hard 1, Medium 5, Easy 9.
const heatMultiplier = (resolution) => ({ 1: 3, 5: 2, 9: 1 })[resolution] ?? 1;
const cluePoints = (clues) => Math.max(1, 6 - clues);

document.querySelector("#points-rows").replaceChildren(...[1, 2, 3, 4, 5, 6].map((clues) => {
  const row = document.createElement("div");
  row.className = "points-row";
  row.setAttribute("role", "row");
  const cells = [clues === 6 ? "6–8" : String(clues), ...[1, 5, 9].map((resolution) => String(Math.round(cluePoints(clues) * heatMultiplier(resolution))))];
  row.replaceChildren(...cells.map((text) => {
    const cell = document.createElement("span");
    cell.setAttribute("role", "cell");
    cell.textContent = text;
    return cell;
  }));
  return row;
}));

const demoDifficulty = document.querySelector("#demo-difficulty");
function renderResolution() {
  const resolution = Number(demoDifficulty.querySelector("input:checked").value);
  document.querySelector("#demo-count").textContent = String(guessCount(resolution));
  document.querySelector("#demo-temp").textContent = String(guessTemperature(resolution));
  document.querySelector("#demo-mult").textContent = `×${heatMultiplier(resolution)}`;
}
demoDifficulty.addEventListener("change", renderResolution);
renderResolution();

// ---------- 02 · Pipeline: fill the example with real numbers ----------

(async () => {
  const words = ["cat", "kitten", "pet", "tiger", "pizza"];
  const [cat, ...others] = await embed(words);
  document.querySelector("#pipe-vector").textContent = `cat → [${cat.slice(0, 3).map((value) => value.toFixed(2)).join(", ")}, …381 more]`;
  document.querySelector("#pipe-similarity").textContent = others
    .map((vector, index) => `${words[index + 1]} ${similarity(cat, vector).toFixed(2)}`)
    .join(" · ");
})().catch(() => {});

// ---------- 03 · Embeddings: a word as colored squares ----------

function renderVector(grid, vector) {
  if (grid.children.length !== vector.length) {
    grid.replaceChildren(...vector.map(() => document.createElement("span")));
  }
  const biggest = Math.max(...vector.map(Math.abs));
  vector.forEach((value, index) => {
    const strength = Math.abs(value) / biggest;
    const color = value >= 0 ? "255 65 0" : "6 74 167";
    grid.children[index].style.background = `rgb(${color} / ${(strength * 0.95 + 0.05).toFixed(2)})`;
    grid.children[index].title = `#${index + 1}: ${value.toFixed(3)}`;
  });
}

const vectorForm = document.querySelector("#vector-form");
async function showVector() {
  const word = cleanWord(document.querySelector("#vector-word").value);
  if (!word) return;
  const [vector] = await embed([word]);
  renderVector(document.querySelector("#vector-grid"), vector);
  document.querySelector("#vector-numbers").textContent = `${word} = [${vector.slice(0, 8).map((value) => value.toFixed(3)).join(", ")}, … 376 more]`;
}
vectorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  showVector();
});

const compareA = document.querySelector("#compare-a");
const compareB = document.querySelector("#compare-b");
async function showComparison() {
  const a = cleanWord(compareA.value);
  const b = cleanWord(compareB.value);
  if (!a || !b) return;
  const [vectorA, vectorB] = await embed([a, b]);
  renderVector(document.querySelector("#compare-a-grid"), vectorA);
  renderVector(document.querySelector("#compare-b-grid"), vectorB);
  document.querySelector("#compare-a-label").textContent = a;
  document.querySelector("#compare-b-label").textContent = b;
  const score = similarity(vectorA, vectorB);
  document.querySelector("#similarity-value").textContent = score.toFixed(2);
  document.querySelector("#similarity-fill").style.width = `${Math.max(0, score) * 100}%`;
  document.querySelector("#similarity-words").textContent = describe(score);
}

function describe(score) {
  if (score > 0.99) return "the same word";
  if (score > 0.7) return "very close in meaning";
  if (score > 0.5) return "clearly related";
  if (score > 0.3) return "loosely related";
  return "mostly unrelated";
}

document.querySelector("#compare-form").addEventListener("submit", (event) => {
  event.preventDefault();
  showComparison();
});

const PAIRS = [["cat", "kitten"], ["cat", "dog"], ["cat", "pizza"], ["king", "queen"], ["hot", "cold"], ["ocean", "sea"]];
document.querySelector("#compare-presets").replaceChildren(...PAIRS.map(([a, b]) => {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "secondary chip";
  chip.textContent = `${a} / ${b}`;
  chip.addEventListener("click", () => {
    compareA.value = a;
    compareB.value = b;
    showComparison();
  });
  return chip;
}));

// ---------- 04 · Meaning map: PCA down to 2D ----------

const GROUPS = [
  ["cat", "dog", "kitten", "lion", "horse", "penguin", "eagle"],
  ["pizza", "cheese", "bread", "apple", "soup", "cake"],
  ["moon", "star", "planet", "rocket", "galaxy", "astronaut"],
  ["rain", "snow", "thunder", "cloud", "storm", "wind"],
];
const mapSvg = document.querySelector("#meaning-map");
let userWords = [];

// Finds the 2 directions where the words differ most and gives each word an (x, y) along them.
// With few words it's easier to work on the word-by-word similarity table (the Gram matrix)
// than on all 384 dimensions; its top two eigenvectors give the same picture.
function pca2d(vectors) {
  const dims = vectors[0].length;
  const mean = Array.from({ length: dims }, (_, d) => vectors.reduce((sum, vector) => sum + vector[d], 0) / vectors.length);
  const centered = vectors.map((vector) => vector.map((value, d) => value - mean[d]));
  let gram = centered.map((a) => centered.map((b) => similarity(a, b)));
  const axes = [];
  for (let component = 0; component < 2; component += 1) {
    let v = gram.map((_, i) => Math.sin(i + 1 + component)); // any starting guess works
    let eigenvalue = 0;
    for (let step = 0; step < 200; step += 1) {
      const next = gram.map((row) => similarity(row, v));
      eigenvalue = Math.hypot(...next);
      v = next.map((value) => value / eigenvalue);
    }
    axes.push(v.map((value) => value * Math.sqrt(eigenvalue)));
    // Remove this direction so the next round finds the second-biggest one.
    gram = gram.map((row, i) => row.map((value, j) => value - eigenvalue * v[i] * v[j]));
  }
  return vectors.map((_, i) => [axes[0][i], axes[1][i]]);
}

async function drawMap() {
  const words = [...GROUPS.flat(), ...userWords];
  const points = pca2d(await embed(words));
  const width = 800;
  const height = 500;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  // Extra room on the right because labels sit to the right of their dots.
  const scale = (value, min, max, start, end) => start + ((value - min) / (max - min || 1)) * (end - start);
  const spots = points.map(([px, py]) => [
    scale(px, Math.min(...xs), Math.max(...xs), 30, width - 110),
    scale(py, Math.min(...ys), Math.max(...ys), 30, height - 30),
  ]);
  // Labels avoid every dot as well as each other.
  const placedLabels = spots.map(([x, y]) => ({ left: x - 6, top: y - 6, right: x + 6, bottom: y + 6 }));
  mapSvg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  mapSvg.replaceChildren(...words.map((word, index) => {
    const group = document.createElementNS(SVG_NS, "g");
    const groupIndex = GROUPS.findIndex((list) => list.includes(word));
    group.setAttribute("class", groupIndex === -1 ? "map-point yours" : "map-point");
    if (groupIndex !== -1) group.dataset.clue = String(groupIndex);
    const [x, y] = spots[index];
    group.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("r", groupIndex === -1 ? "7" : "5");
    const label = document.createElementNS(SVG_NS, "text");
    const [labelX, labelY, anchor] = placeLabel(x, y, word, placedLabels);
    label.setAttribute("x", String(labelX));
    label.setAttribute("y", String(labelY));
    label.setAttribute("text-anchor", anchor);
    label.textContent = word;
    group.append(dot, label);
    return group;
  }));
}

// Tries the label right, left, above and below its dot, and keeps the first spot
// that doesn't cover a label already drawn (text width is estimated from its length).
function placeLabel(x, y, word, placed) {
  const width = word.length * 7.5;
  const options = [
    [10, 4, "start", 10, -10],
    [-10, 4, "end", -10 - width, -10],
    [0, -10, "middle", -width / 2, -24],
    [0, 20, "middle", -width / 2, 6],
  ];
  const box = ([, , , left, top]) => ({ left: x + left, top: y + top, right: x + left + width, bottom: y + top + 16 });
  const overlaps = (a) => placed.some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
  const choice = options.find((option) => !overlaps(box(option))) ?? options[0];
  placed.push(box(choice));
  return choice.slice(0, 3);
}

document.querySelector("#map-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.querySelector("#map-word");
  const word = cleanWord(input.value);
  if (!word || GROUPS.flat().includes(word) || userWords.includes(word)) return;
  userWords = [...userWords, word].slice(-8);
  input.value = "";
  drawMap();
});

document.querySelector("#map-reset").addEventListener("click", () => {
  userWords = [];
  drawMap();
});

// ---------- 05 · From similarity to rings ----------

const RINGS = [60, 120, 185];
const INNER = 45;
const OUTER = 175;
const miniBoard = document.querySelector("#mini-board");

async function drawBoard() {
  const secret = cleanWord(document.querySelector("#board-secret").value);
  const guesses = [...new Set(document.querySelector("#board-guesses").value.split(",").map(cleanWord).filter(Boolean))]
    .filter((word) => word !== secret)
    .slice(0, 14);
  if (!secret || guesses.length === 0) return;

  const [secretVector, ...guessVectors] = await embed([secret, ...guesses]);
  const scored = guesses
    .map((word, index) => ({ word, score: similarity(secretVector, guessVectors[index]) }))
    .sort((a, b) => b.score - a.score);
  const min = scored.at(-1).score;
  const max = scored[0].score;

  // Bars: the raw similarity numbers.
  document.querySelector("#similarity-bars").replaceChildren(...scored.map(({ word, score }) => {
    const item = document.createElement("li");
    item.innerHTML = `<span class="bar-word"></span><span class="bar-track"><span class="bar-fill"></span></span><span class="bar-value"></span>`;
    item.querySelector(".bar-word").textContent = word;
    item.querySelector(".bar-fill").style.width = `${Math.max(0, score) * 100}%`;
    item.querySelector(".bar-value").textContent = score.toFixed(2);
    return item;
  }));

  // Board: the same numbers, ranked from the inner ring (warmest) to the outer ring (coldest).
  const rings = RINGS.map((radius) => {
    const ellipse = document.createElementNS(SVG_NS, "ellipse");
    ellipse.setAttribute("rx", String(radius));
    ellipse.setAttribute("ry", String(radius * 0.82));
    ellipse.setAttribute("class", "ring");
    return ellipse;
  });
  const center = document.createElementNS(SVG_NS, "g");
  center.setAttribute("class", "board-center");
  const pill = document.createElementNS(SVG_NS, "rect");
  const centerLabel = document.createElementNS(SVG_NS, "text");
  centerLabel.textContent = secret;
  centerLabel.setAttribute("text-anchor", "middle");
  centerLabel.setAttribute("y", "5");
  const pillWidth = secret.length * 9 + 28;
  Object.entries({ x: -pillWidth / 2, y: -14, width: pillWidth, height: 28, rx: 14 }).forEach(([key, value]) => pill.setAttribute(key, String(value)));
  center.append(pill, centerLabel);

  const labels = scored.map(({ word, score }, index) => {
    const closeness = max === min ? 0.5 : (score - min) / (max - min);
    const radius = INNER + (1 - closeness) * (OUTER - INNER);
    const angle = index * 2.39996 - Math.PI / 2; // the golden angle spreads labels around the circle
    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("class", "board-guess");
    text.setAttribute("x", (Math.cos(angle) * radius).toFixed(1));
    text.setAttribute("y", (Math.sin(angle) * radius * 0.82).toFixed(1));
    text.setAttribute("text-anchor", "middle");
    text.style.fontSize = `${11 + closeness * 7}px`;
    text.textContent = word;
    const tooltip = document.createElementNS(SVG_NS, "title");
    tooltip.textContent = `similarity ${score.toFixed(2)}`;
    text.append(tooltip);
    return text;
  });
  miniBoard.replaceChildren(...rings, ...labels, center);
}

document.querySelector("#board-form").addEventListener("submit", (event) => {
  event.preventDefault();
  drawBoard();
});

// Draw every demo once the model is ready.
extractorReady.then(() => {
  showVector();
  showComparison();
  drawMap();
  drawBoard();
}).catch((error) => {
  modelStatus.textContent = "Couldn't load the embedding model, so the live demos are off.";
  console.warn(error);
});
