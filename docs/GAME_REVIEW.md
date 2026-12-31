# Game review and hints

How the review decides that a play was good or bad, how far to trust it, and what it can't see.

## The idea

A play is judged only on what the player could know when they made it, never on how the dice or the draw turned out later.

1. **Take the player's own view.** Hidden cards are removed from the position first, with the same redaction that protects online games. Cards the player couldn't see never reach the review.
2. **Fill in the unknown.** Each simulated game deals the unseen cards at random. The player's own deck list is known. The opponent's is guessed: decks run most cards in threes, so a card that has shown up most likely has copies still to come, and the rest comes from their legend's starter lists.
3. **Try every legal play in the same games.** Each option starts from the same deals and the same shuffles, so a lucky draw helps every option equally and the gap between them is about the play.
4. **Play it out.** Two simulated players carry on, each seeing only their own side. They mix three styles of play and sometimes make a random move, so one bot's habits don't decide the answer.
5. **Look closer where it matters.** Quick looks find the best few options. The numbers that are shown come from new games (120 per option) played to the end. If a play looks costly, it is checked again in 240 to 450 more games before it gets a bad grade.

6. **Charge a missed play once.** If the better play could still be made right after the one you chose, that line is tried too, and the better of the two counts. The cost then lands on the step that gave the play up, not on every card played before it.

Early looks stop after a few turns and use a small trained model to say who is ahead. Shown numbers don't, because stopping early was off by 5 to 9 points on the gap between two plays when we measured it. Hints stop after 6 turns to be quick, and their ranges are widened to allow for that error.

## Grades

A grade is the win chance the play gave up against the best play found, in points out of 100.

| Grade | Win chance lost |
|---|---|
| Best | nothing better was found |
| Close call | too close to tell apart |
| Good | under 5 points |
| Inaccuracy | 5 to 10 points |
| Mistake | 10 to 20 points |
| Blunder | 20 points or more |

- **A bad grade needs evidence.** The low end of the likely range has to back it up too (above 0, 5 and 10 points for the three bad grades). Otherwise the grade drops.
- **Costs are pulled in a little.** The best of several noisy results tends to look better than it is, so measured gaps are shrunk toward zero.
- **Decided games are treated gently.** When every option wins under 5% or over 95%, nothing is graded worse than an inaccuracy.
- **Not graded:** forced plays, who goes first, battlefield picks and turns the clock played for you.

The 5, 10 and 20 point steps follow the ones chess sites use for lost win chance.

## Accuracy

**Win chances.** In 768 fresh games, the review's estimate was taken once per game and compared with who went on to win.

| Estimate | Games | Average estimate | Actually won |
|---|---|---|---|
| under 20% | 215 | 6% | 7% |
| 20 to 40% | 115 | 29% | 31% |
| 40 to 60% | 133 | 50% | 56% |
| 60 to 80% | 119 | 69% | 72% |
| over 80% | 186 | 93% | 95% |

**Grades.** 75 plays, half from the bot and half picked at random, were graded the way the site does it and then compared again in 400 new simulated games.

| Grade | Plays | Cost shown | Cost on recheck | Suggested play really was better |
|---|---|---|---|---|
| Best | 32 | 0 | 0 | no cost of 5 points or more was missed |
| Close call or Good | 5 | 3 | 4 | 5 of 5 |
| Inaccuracy | 10 | 8 | 8 | 10 of 10 |
| Mistake | 12 | 15 | 16 | 12 of 12 |
| Blunder | 16 | 42 | 46 | 16 of 16 |

The recheck uses the same simulated players, so it tests the arithmetic and the luck, not whether a strong human would agree.

**Hints.** A simulated player that followed only the hints won 24 of 26 games against the site's bot, with random decks on both sides. An earlier version won 46 of 48.

Measured on bot games, because there are no recorded human games to test against.

## What it can't do

- It is as strong as the simulated players. It misses long plans, bluffs and reads on a person.
- The opponent's deck is a guess from their legend, so a very unusual deck is judged less well.
- Games with three or four players use fewer simulated games and have wider ranges. The trained model covers 1v1 only.
- Attacks are compared as "which units, where to". Rare orderings within a turn may not be tried.

## Hints

A hint is the same comparison, limited to a few seconds, from the asking player's own view.

- **Bot games:** on request by default. Settings can change it to always or off.
- **Online:** off until every player at the table has agreed, each for themselves. Everyone can see whether hints are on. Any player can turn them off for the rest of that game. Nobody is told when a hint is used or what it said.

## Where it runs

Everything runs on the player's device, in background workers, so a live game stays smooth. The last 12 reviews are kept in the browser. Nothing is uploaded.

## Files

- `review-core.js`: views, options, simulated games, comparison and grades
- `review-model.js`: the trained model, made with `tools/review-gen.js` (self-play) and `tools/review-train.py`
- `review-words.js`: turns the numbers into sentences
- `review.js`: records games and runs the workers
- `review-ui.js`, `review.css`: the screen
- `hints.js`: live hints and the online agreement
- `?debug&demo=review` opens a sample review, `?debug&demo=review&fresh` analyses it again on the spot

## Sources

- Chess.com, [How are moves classified?](https://support.chess.com/en/articles/8572705): grades from lost win chance
- Lichess, [Accuracy](https://lichess.org/page/accuracy): win chance rather than raw score
- Smith and Winkler (2006), The Optimizer's Curse: why the best of several estimates looks too good
- Long, Sturtevant, Buro and Furtak (AAAI 2010), Understanding the Success of Perfect Information Monte Carlo Sampling: when dealing random hidden cards works, and its limits
- Tesauro and Galperin, [On-line Policy Improvement using Monte-Carlo Search](https://arxiv.org/abs/2501.05407), and backgammon rollouts: comparing plays by simulated games
- [Hearthstone win prediction challenge](https://arxiv.org/abs/1708.00730): how well a card game's winner can be predicted at all
- Baron and Hershey (1988), Outcome bias in decision evaluation: judging the decision, not the result
