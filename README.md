# Rift Engine

A browser table for the **Riftbound** trading card game that runs the rules for you, so players only make decisions.

- **Automated rules:** awaken, hold scoring, channel and draw each turn; auto-pay from runes (exhaust and recycle, Accelerate, Legion); standard moves and Ganking; showdowns with focus; combat with Assault, Shield, Tank and lethal damage assignment; conquer, hold, the final point rule and burn out.
- **Card effects:** a text parser turns common card text (draw, deal damage, kill, buff, stun, ready, tokens, channel, recall and more) into effects. About a quarter of cards resolve fully on their own and about 60% at least partly. Anything else is flagged in the log, with hand tools to adjust damage, might, score and so on.
- **Decks:** import Piltover Archive deck codes (v1–v6, the format most deck sites share) or plain text lists, export both, and auto-build a legal starter deck for any legend.
- **Community board:** share decks and play other players' decks.
- **Ways to play:** vs bot, online rooms with a 5-letter code, pass-and-play, or watch bots play. Roll for turn order, autopilot, hints and rewind.
- **Table:** a mirrored playmat (legend and champion, base, deck and trash, rune row) with the battlefields on the centre line, card animations for draws, plays, moves, reveals, deaths and spell casts, and hover zoom.
- **Card images** on the standalone site.

## How it's built

Plain HTML, CSS and JavaScript with no build step for the page itself.

| File | What it is |
|---|---|
| `index.html` | Page shell and styles |
| `app.js` | UI: lobby, decks, community board, game table, online rooms |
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
```

Add `?net=local` to the URL to test online rooms between two tabs of one browser.

The community board needs a Vercel Blob store connected to the project (`BLOB_READ_WRITE_TOKEN`). Without it, the board shows as unavailable and everything else works.

## Credits and legal

Rift Engine is a fan-made, non-commercial project. It was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. Card names, text and images are © Riot Games.

- Card data comes from Riot's official card gallery via the community dataset in [KalimbaPro/riftbound-api](https://github.com/KalimbaPro/riftbound-api).
- The deck code format is the [Piltover Archive RiftboundDeckCodes](https://github.com/Piltover-Archive/RiftboundDeckCodes) format; this project implements it independently from the published spec.

The code in this repository is MIT licensed. The license does not cover Riot Games' content.
