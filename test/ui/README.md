# UI checks (jsdom)

These drive the real page (`index.html` + `engine.js` + `net.js` + `app.js`) in jsdom, with `?debug` exposing the UI state.

```
npm i --no-save jsdom@24
node test/ui/smoke.js    # setup screen, 1v1 / 3p / 4p / 2v2 tables, battlefield pick, rune pooling, hand-tool limits, best of 3
node test/ui/online.js   # host + 2 guests + spectator over a fake network: seats, hidden hands, play, disconnect and rejoin
node test/ui/review.js     # the review screen: stepping, graph, grades, full decision, keyboard, focus, screen-reader text
node test/ui/reviewhook.js # real games recorded and reviewed end to end, and that no record holds a hidden card
node test/ui/hints.js      # hints in bot games, and online only while every player agrees
```
