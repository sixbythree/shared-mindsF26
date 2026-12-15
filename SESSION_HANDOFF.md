# Session Handoff — Shared Minds (NYU ITP, Fall 2026)

_Last updated: 2026-12-14_

## What this repo is
Weekly assignments for the Shared Minds class, published as a static site on GitHub Pages (`index.html` at the root links to each project). Shared backend: Firebase project `shared-mindsf26` (Firestore, rules in `firestore.rules`) and the ITP/IMA Replicate proxy (`https://itp-ima-replicate-proxy.web.app/api/create_n_get`).

## Projects
| # | Folder | Status |
|---|--------|--------|
| 01 | `bouncing_ball/` | Done |
| 02 | `nano_banana_2/` | Done: prompt → image, shared draggable Firestore gallery |
| 03 | `a04_triads/` | Built 2026-10-29: Triads (see below). Live: https://sixbythree.github.io/shared-mindsF26/a04_triads/ |
| 04 | `a05_100/` | Draft 2026-10-26: 100, a social app capped at 100 connections (see below) |
| 05 | `a06_textual_charades/` | Built 2026-10-21: Textual Charades (see below). Live: https://sixbythree.github.io/shared-mindsF26/a06_textual_charades/ |
| 06 | `a07_spatial/` | Built 2026-10-28: Decisions (see below). Live: https://sixbythree.github.io/shared-mindsF26/a07_spatial/ |
| 07 | `a08_human_nature/` | Built 2026-11-03: Human Nature (see below). Live: https://sixbythree.github.io/shared-mindsF26/a08_human_nature/. Frozen as submitted; continued for the Winter Show in `~/GitHub/projects/human-nature` |
| 09 | `a10_/` | 2026-11-18: notes only (Level). Post written; manifesto and Colab notebook still to come |
| 12 | `a12_one_wall/` | Final project, live and shared since 2026-12-09: One Wall (see below). Live: https://sixbythree.github.io/shared-mindsF26/a12_one_wall/. A11 skipped |
| 08 | `a09_gray_point/` | Built 2026-11-13: Gray Point (see below). Live: https://sixbythree.github.io/shared-mindsF26/a09_gray_point/ |

## A12 One Wall (current focus)
- Final project. Name **One Wall**, tagline "One Wall at a time". From the user's MoMA x Anthropic sprint statement: instead of prompting AI, a prompt hangs on a wall and people respond with words, pictures, GIFs and short voice notes.
- **Design is the user's mockups**: pure white, Inter, magenta `#C9296A` (sampled from their Post button), magenta arrow cursor (SVG data-URL `--cursor`), logo "One Wall / at a time" top-left, prompt centered on top. My first take (serif, wobbly outlines, off-white) was replaced.
- Files (no build): `index.html`; `style.css`; `script.js` (routing `#wall/<id>`, home cards, endless wall + zoom/pan, composer, type-to-post, GIFs, posting, likes, viewer + comments, sharing, By meaning); `store.js` (Firestore `oneWallPosts` + `comments`, `oneWallWalls` share counts; falls back to localStorage `one-wall-posts-v1` / `-comments-v1` / `-walls-v1`, or `?local`); `media.js` (image → 256px JPEG; voice ≤20s, 48 peaks); `prompts.js` (the user's three walls: love, trust, ex); `giphy-config.js` (the user's GIPHY key, committed 2026-12-09 with `BOUNCER_SKIP=1`; the secret scan flags it). Firebase config loaded from `../nano_banana_2/firebase-config.js`.
- **Endless wall**: positions are in "screens" from the first screen (0–1 = the window you land on, min 1024 × 700), so posts keep their place; anything beyond continues outward. `#notes` is a zero-size layer moved with `translate/scale` (`state.view`); notes need `width: max-content; max-width: 310px` because of that (otherwise text wraps per letter). Zoom 0.12–2.5× with wheel/trackpad pinch/Safari gesture events/touch pinch, drag to pan (press without moving = click), Reset view button.
- Composer: click → opens there (second click on the same spot closes); typing anywhere → opens under the mouse or nearest open space (`findOpenSpot` → `nearestFree` spiral, 14px gap), keeps the letter; Esc closes. `+` → image / mic / GIF; GIF panel has its own search box (debounced 350ms, trending when empty). New posts light up (`.fresh`), wall glides to them if out of view.
- Posts: frameless; text size shrinks with length (13px → 7.5px) and long ones tilt; hover ♡ and comment with counts; likes per browser in localStorage `one-wall-liked`. Viewer: picture/GIF, words, voice player, likes, comments.
- Home: white cards, "🔥 Shares · Posts" (compact k/M), 🔥 = most posts in the last 24h; share button on each card and by the prompt (share sheet or copy link, counts a share).
- By meaning: `multilingual-e5-large` via the Replicate proxy, PCA to 2D on the first screen; needs 3+ written answers.
- Firestore rules **deployed 2026-12-09** (whole `firestore.rules`, so Triads, Human Nature and 100 rules went live too). The wall is shared. Posts can't be moved or deleted by the rules: remove one in the Firebase console.
- **No overlaps**: `layoutWall()` places posts oldest first and moves any that would overlap an earlier one to the nearest open space (`state.layout`); re-runs when a picture loads. On Post, `measurePost()` builds the note in a hidden `#measure` layer and the post is saved at the nearest open spot to the click. Commit `b4992fe`, **not pushed yet**.
- **Sign-in to post** (2026-12-09): Google via Firebase Auth (`firebase-auth-compat`). `Store.needsSignIn` / `signIn()` / `signOut()` / `onUser()`; Post asks for the popup before any await and keeps the draft; `#account` top right. Each post is written in a batch with `oneWallOwners/{postId}` `{ uid, createdAt }`, readable only by its author; the post has no uid, so the wall stays anonymous. Rules: post create needs auth and `existsAfter` its owner doc. Deployed. Likes and comments still open to anyone.
- **Arrange by meaning indicator**: `#meaningNote` under the prompt (`showMeaningNote(text, kind)`): loading is a 14px spinning magenta ring with the text hidden for screen readers; done, error and info are short lines that fade after a few seconds.
- Home cards centered with auto margins on the first and last card.
- Composer readiness: `.field:has(textarea:placeholder-shown)::before` draws a blinking 2px magenta bar while the field is empty (real caret hidden until you type, then magenta); placeholder "Start typing…"; border stays black. GitHub Pages caches files for 10 min: Cmd+Shift+R to see changes.
- Playtest posts from 2026-12-02 (15 posts, 6 comments, 1 like) are on the shared wall as `playtest-*`, dated 2026-12-09.
- Testing: the user runs it with `python3 -m http.server` (from inside `a12_one_wall/`, so it's at `/`). My headless Chrome / local server attempts were blocked by the permission check; logic checked in Node (zoom, open-space search, number format, PCA).
- `?debug` exposes `window.oneWall`.
- Portfolio post live: https://www.six-hq.com/itp/semester-3/shared-minds/12-one-wall (source `content/itp/semester-3/shared-minds/12-one-wall.md` in the portfolio; `12-proof-of-concept` redirects). The brief's "View PDF" points at the itpima brief page because the PDF link's Firebase token trips gitleaks.
- **Portfolio deploys**: a push to master now deploys production from git (committed files only); `vercel --prod` from `~/GitHub/portfolio` deploys the folder, uncommitted files included. The user deploys themselves. The folder's A2Z work is uncommitted, so a push drops the A2Z 08 deck and `/itp/textual-charades` until it's committed.
- A13 Reactions post (playtest notes) and the final deck (six-hq.com/itp/semester-3/shared-minds/14-final-project-deck, file `itp/semester-3/shared-minds/14-final-project-deck.html`) are live. A14 writeup live (2026-12-14): six-hq.com/itp/semester-3/shared-minds/14-final-project. Demo video, real screen grabs and the user's A13 reflection still to come.
- People's first posts (15 posts, 6 comments) lived only in the user's browser (localStorage, origin `http://[::]:8003`); exported and saved to `~/GitHub/backup/sixbythree/shared-mindsF26/one-wall/2026-12-02-posts.json`, not committed (other people's answers). Good material for A13 Reactions.

## A09 Gray Point
- Renamed from Black Point on 2026-11-18 (folder `a09_black_point/` → `a09_gray_point/`, live URL changed; the old URL is gone). The tone curve's "Black point"/"White point" labels keep their technical names.
- Interface Metaphor assignment. No-build page: `index.html`, `style.css`, `script.js` (flow, tone curves, drawing, results), `hand.js` (camera + ml5 1.4.0 handPose, palm size), `statements.js` (statement sets, Shuffle, Ask the machine).
- Lean (`hand.js` + `leanFromHand` in `script.js`): palm length (wrist → index/middle/pinky knuckles, averaged) and palm width (index → pinky knuckle), each the median of the last 5 hand results, compared with a calibrated resting hand (median over 1.5s). The lean uses whichever ratio changed *less*, so turning or tilting the hand (which shrinks only one) doesn't read as a lean. `LEAN`: all the way in at 1.6×, out at 0.62×, 10% dead zone, 0.2s smoothing; a lost hand holds its last lean for 1s (`holdFor`), then eases to neutral. Checked with synthetic hands in Node (turn 35° → 0, tilt 35° → 0, 30% closer → 0.44, one misplaced knuckle → 0). Same `<video>` width/height fix as A08.
- Curves (`curveFor`, `lutFor`): leaning in moves the black point up and the white point down (`MAX_CRUSH` 0.42). Leaning out solarizes: points (0,0) → (p,1) → (1,0) with p = 1 + lean, so the brightest tones flip first and full lean is a negative. The straight slide to the inverse was dropped because it went flat gray halfway.
- Statements: seven curated sets of ten in `SETS` (Small to big, Philosophers from PhilPapers Survey topics, People and love, Work and money, Time and death, Minds and machines, Truth and belief), each ordered small → big. `shuffledSet()` takes position i from a random set's i-th statement. `machineSet(topic)` asks `openai/gpt-4o-mini` through the Replicate proxy for `{title, statements[10]}` (about 3s); on failure it falls back to Shuffle. Picker chips on the intro (remembered in localStorage `gray-point-set`, or `?set=<id>`); the set is prepared while the camera and model load. Results have New statements (back to the picker; camera and model stay loaded) and Same ten again.
- Each statement lasts 6s (+0.9s gap); the answer is the mean lean over the last 3s, and that frame is saved (480×480). Results: the average of the ten LUTs is the filter (live view), the ten frames through their own curves averaged (Your ten, averaged), Color slider (results open at 100% saturation; statements play in black and white), Pixels slider (block size 1–48 stage px on a squared curve, drawn small then scaled up without smoothing; `state.pixel`, `?pixel=`), Save image (PNG), ten cards and a reading (counts, hardest in/out, yes vs. no strength).
- Without a camera, the arrow keys lean and a drawn figure stands in. Test params: `?answers=0.6,-0.4,…` (scripted leans, keys path, ticks on a timer for headless), `?seconds=`, `?camera=off`, `?view=average`, `?sat=`, `?debug` (`window.grayPoint`).
- Tested with headless Chrome over the DevTools protocol (a Node script in the session scratchpad): full scripted runs, results, averaged view, phone width, and the camera path with a fake webcam (ml5 and the hand model load, waits at calibration). **Not tried with a real hand yet.**
- Portfolio post: content/itp/semester-3/shared-minds/09-interface-metaphor.md (title 09 Gray Point, notes image, five screenshots, square thumbnail, `live:` link). Committed in the portfolio (the user's db4fed7, then the Gray Point update).
- The HW 9 PDF stays local (ignored).

## A08 Human Nature
- **Continued for the ITP Winter Show 2026 (2026-12-13)** in its own repo, `~/GitHub/projects/human-nature` → https://github.com/sixbythree/human-nature, live at https://sixbythree.github.io/human-nature/. This folder stays as submitted; don't develop it here.
- No-build page: `index.html`, `style.css`, `script.js` (field, render loop, keyboard fallback), `plants.js` (species, growth rules, drawing), `gestures.js` (webcam + ml5 1.4.0, loaded only when the camera starts).
- ml5 without p5: `ml5.bodyPose()` / `ml5.handPose()` return promises and must be awaited. bodyPose is MoveNet SINGLEPOSE_LIGHTNING; handPose is `lite`, 2 hands. Positions are mirrored by hand (no `flipped`), with distances corrected for the camera's aspect ratio.
- Gestures: O over the head (held 0.35s) = sun; back of an open hand toward the camera, held 0.3s = rain (palm vs back from handedness, taken from the nearest body wrist when possible, plus knuckle order); one arm up fast = throw seeds; shake an OK sign = sow (seeds fall below the hand while shaking; the arm-swing throw was removed); one flat hand down fast = chop, from body or hand tracking (cuts off rain that just started); fist (3+ fingers curled) = drag the view (smoothed palm, dead zone, the view eases to `camTarget` and glides on release); pinch = the OK sign (thumb meets the index *tip*, middle finger out) held still 0.3s = select a plant and open its card, pinch again to close; a chop cuts only the selected plant (nothing selected = a hint, no cut). Thresholds are in `TUNING` at the top of `gestures.js`, calibrated on real handPose output from sample photos.
- **The `<video>` needs `width`/`height` attributes** (set after the stream starts) or handPose never finds a hand. This was why hand gestures didn't register at first.
- Hand gestures are computed once per new handPose result. Gestures are exclusive: one held gesture (`active`: sun, rain, drag) at a time, a quiet gap after any gesture (`afterHeld`, `afterQuick`), and the O overrides rain and drag.
- Ghost hands are drawn on the field (no arms, no mirror preview; they turn gold while you hold the O); hands are capped in size around the palm (`ghostHandSize`). `?debug` exposes `window.humanNature`.
- Tested: Node checks with real hand keypoints (12 pass) and headless Chrome with a fake webcam made from hand photos. Still not tried by a person on a real camera beyond the first report.
- Keyboard fallback: hold O sun, R rain; S throws seeds at the mouse; click a plant to select it (click again to close), C cuts the selected plant; drag to pan. Esc pauses (freezes the field, gestures ignored). "Show me" in the camera pill (or M) shows a mirrored webcam view in the corner for recording; remembered in localStorage `human-nature-mirror`. Keys with Cmd/Ctrl/Alt are left to the browser.
- Plants: 7 crops (tomato, pepper, eggplant, blueberry, strawberry, sunflower, pumpkin) and 4 weeds (dandelion, thistle, crabgrass, bindweed). Crops grow only in the sun, need water, flower, then fruit ripens in the sun. Barren chance 12% + thirst time. Weeds grow on water alone, drink from neighbours, spread. Pace numbers in `RULES` in `plants.js`.
- Field is 3 screens wide, saved to localStorage (`human-nature-field-v1`). `?speed=10` fast-forwards time for testing and demos.
- Farm game (2026-11-03): `farm.js` holds the profile (coins, seeds, fruit, owned farms, each farm's plants), prices, `LOCATIONS` and saving; `scenery.js` draws each location's view. Pinch a ripe plant to pick it (fruit + 2 seeds; 3 harvests then "spent"); sowing uses the chosen seed from the bag; point one finger up to open the seed picker (1–7 or click with a mouse); Market sells fruit; Farms buys/visits Seaside Cliffs (150), Mountain Valley (400), Lakeside (800), Desert Oasis (1500), each with its own field, view and dry/grow multipliers. Frozen while away.
- Saving: localStorage `human-nature-profile-v2` (migrates the old `human-nature-field-v1`); signed in with Google, also Firestore `humanNatureFarms/{uid}` as one JSON string (rules in `firestore.rules`, **not deployed yet**). The account's farm wins over the browser's when you sign in.
- Portfolio post: content/itp/semester-3/shared-minds/08-body.md (title 08 Human Nature, notes, three screenshots, square thumbnail, `live:` link).

## A04 Triads
- No-build page: `index.html`, `style.css`, `script.js`, `firebase-config.js`. Colors only (an images mode was built and then removed at the user's request).
- Piano C4–C6 (black keys drawn black, played keys light green), Web Audio synth. Computer keys A–' (black keys W E T Y U O P), Z/X octave, or tap. Holding three keys of a triad sets the chord.
- Each note shows a color in one of three frames, lowest on the left; hue comes from the circle of fifths (`colorFor`).
- Chord picker (root + major/minor/diminished/augmented), three buttons to play one inversion, and Play the set (all three inversions, then "The set, in silence": a slideshow of the three color orders, one at a time, with ← → buttons, arrow keys and dots).
- Save a set (name + chord) to localStorage and the Firestore `triadsSets` wall; click a wall card to load it. Rules for `triadsSets` are in `firestore.rules` but **not deployed** yet, so saves only stay in the browser.
- Portfolio post: content/itp/semester-3/shared-minds/04-time.md (title 04 Triads, `live:` link, square thumbnail 04-time-thumb.png). The "The idea" section still describes images.
- The HW 4 PDF stays local (ignored).

## A07 Decisions
- three.js 0.160 (importmap, no build). `world.js` builds the scene, styles and figure; `script.js` runs the game, judge and controls.
- World: hill, instanced trees, stream, climbable mountains (heightfield with contour lines), a cave at the foot of the left mountain with a low door (1.9) that only children fit through, a sun that crosses the sky over a lifetime.
- Two looks: Ink (default, black outlines on white like the sketch) and Watercolor; `?style=` or localStorage `decisions-style`.
- Figure is a 3D version of the user's sketch (round head, bell body, pod legs, thin arms). `growFigure(rig, growth)` reshapes it from baby to adult.
- Life starts at age 1, crawling; stages baby → toddler (2.5) → child (5) → teen (12) → adult (18), by how grown you are, not age. Childhood years pass at 0.12/s, adult years at 0.25/s; life ends at 90.
- Judge: `openai/gpt-4o-mini` via the Replicate proxy invents a hidden one-sentence creed, offers three objects a round, verdicts good / bad / end (end allowed from round 3).
- Good: lighter/faster (strength +0.3w, max 3.2), aging slower, unstuck, small growth head start. Bad: heavier (strength −0.22w, min 0.2), aging faster, stuck at current stage until a good choice.
- Controls: WASD/arrows walk, mouse drag turns and tilts the camera (up to the sky). Touch: hold one finger to walk forward, two to back up, drag to turn/look, tap to jump.
- Portfolio post: content/itp/semester-3/shared-minds/07-spatial.md in the portfolio repo (not deployed as of 2026-10-28).

## A05 100
- Social app capped at 100 connections. Each connection has a temperature from mutual engagement: an in-app call over 5 min, or messaging, on a given New York calendar day. Hot 6–7 of last 7 days, warm 3–5, cold 1–2; gone after 7 days with nothing, then neither person can reconnect for 30 days.
- All rule constants and day math live in `a05_100/rules.js`, shared by the interface (`script.js`), demo store (`store-demo.js`) and Firebase store (`store-firebase.js`).
- Posts (text/image/video link) with heat and comments; they don't count as engagement. Open switches in `rules.js`: `PUBLIC_HEAT`, `COMMENTS_COUNT_AS_TALKING`.
- Activities (`activities.js`, Firestore `hundredActivities`): Watch, Read, Study with anyone in your 100; 5 min together counts as a shared day (`ACTIVITIES_COUNT_AS_TALKING`).
- Demo mode: ~140 LLM-backed fake people and a Next day button, no sign-in needed.
- Firestore collections: `hundredUsers`, `hundredConnections` (+ `messages`), `hundredPosts` (+ `comments`), `hundredActivities` (+ `chat`, `notes`), `hundredCalls` (+ ICE candidates). Rules are in `firestore.rules`; deployment to `shared-mindsf26` not confirmed this session.
- `logo.svg` is force-added (the repo ignores `*.svg`). The HW 5 PDF stays local (ignored).

## A06 Textual Charades
- Player gets a secret word (90s game), types clues without saying it; `openai/gpt-4o-mini` guesses; guesses are placed on a radial board by `multilingual-e5-large` cosine similarity to the secret word.
- Resolution slider (1–10) → guess count (5–23), guesser temperature, board spread.
- Translated clues are blocked: each clue is translated to English by the LLM in parallel with guessing, then the "no saying the word" rule runs on the English.
- Firestore collections: `charadesPlayers` (live leaderboard, one row per Google account ID), `charadesRounds` (recent-rounds feed, records uid and resolution). Rules deployed 2026-10-21.
- Google sign-in (Firebase Auth, provider enabled; `sixbythree.github.io` authorized). Players show under their Google first name (rules enforce it); shared first names get different colors.
- Scoring: clue points (5 → 1) × resolution multiplier (×3 at 1 → ×1 at 10); the hottest resolution used in the round counts.
- Mobile: no page scroll; leaderboard is a slide-in panel. Board rings animate like water ripples.
- 367 secret words in `words.js`. On sign-in the game loads the player's played words from `charadesRounds` (by uid) and skips them until the list is exhausted.
- Clock pauses while models are thinking.
- Six brand design (light theme only). Live: https://sixbythree.github.io/shared-mindsF26/a06_textual_charades/
- Portfolio post: https://www.six-hq.com/itp/semester-3/shared-minds/06-textual-charades (source in the portfolio repo, `content/itp/semester-3/shared-minds/`). Only numbered assignments go in the portfolio; bouncing_ball and nano_banana_2 are classwork and stay out.

## Run locally
```
cd "/Users/sammyoge/GitHub/nyu/semester 3/shared_minds"
python3 -m http.server 8000
```
Open http://localhost:8000. Each project is self-contained, so serving from its own folder also works.

Pushing `main` deploys GitHub Pages (https://sixbythree.github.io/shared-mindsF26/).

## Next
See `docs/roadmap.md`.
