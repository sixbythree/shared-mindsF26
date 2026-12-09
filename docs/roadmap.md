# Roadmap — Shared Minds

## One Wall (A12, final project)
- More sign-in options beyond Google (Apple, Facebook, X, GitHub via Firebase Auth); then use the private `oneWallOwners` records to show your own posts, tell you about comments, and set per-person limits
- Posts stay anonymous; once you make a connection with someone, you can see which posts are theirs (an idea the user is still thinking through, 2026-12-09)
- Playtest asks (2026-12-02): a back button and a home that feels like home; cursor change on hover; posts that feel pinned on; less leading questions; people start their own walls and set how long they last; drawing; a 3-post limit; hide "0 shares"; "meet me at x, y" impermanence mode
- Keep the GIPHY key private with a `/api/giphy` proxy on the portfolio's Vercel (discussed, skipped for now)
- Moderation for a public wall (report/hide, or a curator queue) and a way to take down your own post
- Curators hang new prompts (walls) without editing code
- By meaning for pictures and recordings too (caption or transcribe, then embed)
- Show what connects responses (lines between close answers, or the walls between far ones)
- Font "hands" (three curated faces under an Aa tool), if wanted — discussed, not built
- Live exhibition mode for a gallery wall (projector view, QR code to post from a phone)

## Gray Point (A09) follow-ups
- Play-test the hand lean on a real camera; tune `LEAN` in `script.js` (in/out ranges, dead zone, smoothing)
- Shared filters: save each person's averaged curve to Firestore and show how others leaned on the same statements
- Write your own ten (typed statements), and share a set by link
- A stronger model for Ask the machine if the proxy offers one (gpt-4o-mini still slips in safe statements)
- Try a color run from the start (the notes ask about black and white vs. color and saturation)

## Human Nature (A08) follow-ups
- Play-test with a real body on camera; tune the O, flutter, throw and chop thresholds (`TUNING` in `gestures.js`)
- Seasons or a day/night cycle so the field changes over a longer session
- A shared field in Firestore so several people tend the same plants
- A sun that lingers after the O drops (holding arms up is tiring; seen in the play recording)
- Visit other players' farms

## Triads (A04) follow-ups
- Update the portfolio post's idea section to say the app uses colors
- Decide whether the wall is still worth keeping now that sets are just a name and a chord

## Textual Charades (A06) follow-ups
- Accept near-synonym matches (e.g. "kitten" for "cat") using an embedding-similarity threshold or LLM judge
- Multiplayer rooms: humans guess alongside the machine in real time
- Show similarity score on hover or in a legend
- Taller board shape in portrait so guesses don't crowd the center on narrow phones
- Option to keep the clock running while models think (harder mode)

## 100 (A05) follow-ups
- Auto-detect what's playing in streaming apps (needs a browser extension; demo simulates it)
- Activities-based revenue model written up and reflected in the app
- Decide public vs private heat and whether comments count as talking

## Decisions (A07) follow-ups
- Play-test and tune pacing: rounds per life, strength and aging numbers, how often "end" appears
- Clouds or stars so looking up at the sky has something to see
- Sound: footsteps, ambient wind, a cue for good and bad choices
- Show the body's growth history on the ending screen (age at each stage, when you got stuck)
