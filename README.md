# Rift Engine

A browser table for the **Riftbound** trading card game that runs the rules for you, so players only make decisions.

- **Automated rules:** awaken, hold scoring, channel and draw each turn; auto-pay from runes (exhaust and recycle, Accelerate, Legion, additional costs, Repeat); pool energy and power from runes by hand; standard moves and Ganking; showdowns with focus and showdown-begins triggers; spells and activated abilities on the chain with response windows; combat with Assault, Shield, Tank and lethal damage assignment, surviving attackers falling back to base; conquer, hold, the final point rule and burn out.
- **Card effects:** a text parser turns common card text (draw, deal damage, kill, buff, stun, ready, tokens, channel, recall and more) into effects. About a quarter of cards resolve fully on their own and about 60% at least partly. Unique cards such as Baron Nashor (Baron Pit), Diana (pay and predict) and Gold gear tokens are handled. Anything else is flagged in the log, with hand tools to adjust damage, might, score, runes and recycling. Hand tools only touch your own cards unless a flagged effect lets you reach an opponent's.
- **Decks:** import Piltover Archive deck codes (v1–v6, the format most deck sites share) or plain text lists, export both, and auto-build a legal starter deck for any legend.
- **Community board:** share decks and play other players' decks.
- **Ways to play:** 1v1, 3- and 4-player free-for-all, and 2v2, vs bots, pass-and-play, or online rooms of up to 4 with a 5-letter code (spectators, chat, rejoin, bots fill empty seats). Optional battlefield pick at game start and best-of-3 matches for 1v1. Roll for turn order, autopilot, hints and rewind.
- **Table:** a mirrored playmat (legend and champion, base, deck and trash, rune row) with full-art battlefields on the centre line, drag a card to play or move it, card animations for draws, plays, moves, reveals, deaths and spell casts, and hover zoom.
- **3D unit models:** 104 champion models and 11 jungle unit models load on demand when a matching card reaches a battlefield. An elevated view shows units facing opponents and stepping into attacks. The 3D unit models switch is in Settings.
- **Card images** on the standalone site.
- **How to play:** an optional guide on its own tab (12 short chapters, each with a three-line summary and the fine print folded away), a keyword glossary with search, a Rules button at the table, tappable keywords on cards, and opt-in tips for practice games that explain each new thing once.
- **Settings:** one panel (the gear in the top bar, or Settings at the table) with tabs for Sound (a master volume and one for each kind of sound), Theme (a color wheel for the whole site, and the home page picture), Board, Cards, Gameplay and Help. Works by keyboard and screen reader. Saved on the device.
- **Home page picture:** an original painted valley with a floating crystal, at dawn, by day, at dusk or at night by the visitor's clock.
- **Played cards and card history:** cards other players play pop up big in the middle of the screen, or (in Settings) above the action buttons, under the log. The top right of the game log shows the last played card, and Card history opens every play this game, newest first.
- **Game review:** after a game, step through every decision with the board as you saw it, a win-chance graph, a grade for each play and the play that did better. Play on from any point against the bot, and see which habits cost you most. Recent games stay on the device. Works for bot games and online games, and never shows a card you couldn't see.
- **Hints:** ask for a suggestion during a bot game. Online, hints work only while every player agrees.
- **Lanes layout:** an optional board where battlefields become tall lanes between the players, each player has a hero panel (score, runes, legend, champion, deck, trash) in a corner, and the lanes tilt toward you on wider screens. Classic stays the default.

## How it's built

Plain HTML, CSS and JavaScript with no build step for the page itself.

| File | What it is |
|---|---|
| `index.html` | Page shell and styles |
| `app.js` | UI: lobby, decks, community board, game table, online rooms |
| `theme.js` | The color theme: turns one picked color into the whole palette, readable at any hue. Default: nexus blue |
| `sky.js`, `sky.css` | The home page picture and which time of day it shows |
| `settings.css` | The Settings panel (its markup is in `app.js`) |
| `learn.js` | How to play guide, keyword glossary and coach tips |
| `review.js`, `review-ui.js`, `review.css` | Game review: records games, runs the analysis in the background and shows the review screen |
| `review-core.js`, `review-words.js`, `review-model.js`, `review-worker.js` | The analysis: compares plays by simulating games from what the player could see. How it works and how accurate it is: [docs/GAME_REVIEW.md](docs/GAME_REVIEW.md) |
| `hints.js` | Live hints and the online agreement |
| `engine.js` | Rules engine, card text parser, deck codes, bot. Generated from `src/` by `tools/assemble.py` |
| `net.js` | Online transport: an encrypted relay over public MQTT brokers on the standalone site (WebRTC via PeerJS with `?net=p2p`), or the Claude artifact room capability |
| `cards.json` | Compact card database, built by `tools/build_db.py` |
| `api/decks.js` | Vercel Function for the community board, stored in Vercel Blob |

### Online play

Rooms are host-authoritative. The host's browser runs the engine, applies the guests' actions, and sends each player a copy of the state with hidden information (other hands, deck order, face-down cards) removed. On the standalone site, messages go through public MQTT brokers over secure WebSockets (HiveMQ, EMQX and Mosquitto at once, de-duplicated), so rooms work behind home, school and office networks that block direct browser-to-browser connections. Payloads are AES-GCM encrypted with a key derived from the room code. The host's tab has to stay open.

### Development

```bash
python3 -m http.server 8000      # serve the page
python3 tools/assemble.py        # rebuild engine.js after editing src/
node test/sim.js 60              # 60 bot-vs-bot games as a smoke test
node test/sim_multi.js 10        # free-for-all and 2v2 games
node test/rules.js               # targeted rules checks
```

UI tests run the page in jsdom; see `test/ui/README.md`.

Add `?net=local` to the URL to test online rooms between two tabs of one browser.

The community board needs a Vercel Blob store connected to the project (`BLOB_READ_WRITE_TOKEN`). Without it, the board shows as unavailable and everything else works.

## Credits and legal

Rift Engine is a fan-made, non-commercial project. It was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. Card names, text and images are © Riot Games.

- Card data comes from Riot's official card gallery via the community dataset in [KalimbaPro/riftbound-api](https://github.com/KalimbaPro/riftbound-api).
- The deck code format is the [Piltover Archive RiftboundDeckCodes](https://github.com/Piltover-Archive/RiftboundDeckCodes) format; this project implements it independently from the published spec.

The code in this repository is MIT licensed. The license does not cover Riot Games' content.
