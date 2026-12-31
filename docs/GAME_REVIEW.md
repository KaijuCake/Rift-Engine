# Game review and hints

How the review decides that a play was good or bad, how far to trust it, and what it can't see.

## The idea

A play is judged only on what the player could know when they made it, never on how the dice or the draw turned out later.

1. **Take the player's own view.** Hidden cards are removed from the position first, with the same redaction that protects online games. Cards the player couldn't see never reach the review.
2. **Fill in the unknown.** Each simulated game deals the unseen cards at random. The player's own deck list is known. The opponent's is guessed: decks run most cards in threes, so a card that has shown up most likely has copies still to come, and the rest comes from their legend's starter lists.
3. **Try every legal play in the same games.** Each option starts from the same deals and the same shuffles, so a lucky draw helps every option equally and the gap between them is about the play.
4. **Play it out.** Two simulated players carry on, each seeing only their own side. They mix three styles of play, mostly the strongest one we have, and sometimes make a random move, so one bot's habits don't decide the answer.
5. **Look closer where it matters.** Quick looks find the best few options. The numbers that are shown come from new games (120 per option) played to the end. If a play looks costly, it is checked again in 240 to 450 more games before it gets a bad grade.
6. **Charge a missed play once.** If the better play could still be made right after the one you chose, that line is tried too, and the better of the two counts. The cost then lands on the step that gave the play up, not on every card played before it.

Early looks stop after a few turns and use a small trained model to say who is ahead. Shown numbers don't, because stopping early puts the gap between two plays off: by about 5 points after 4 turns, 4 after 6 and 3 after 8 (52 fresh positions). Hints stop after 8 turns to be quick, and their ranges are widened to allow for that error.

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

## The reasons

"More on why" says what the suggested play sets up, what it stops, and where the other play falls short. A reason has to pass a test before it is shown:

1. **Find what differs.** In the same simulated games, count what happens before your next turn is over after each of the two plays: points scored at each battlefield (yours and the other side's), units in view that are lost, and cards from your hand that get played this turn. Only cards you can see are ever counted by name.
2. **Take it away.** For each of the biggest differences, play the games again and undo that one thing as soon as it happens: hand the point back, put the lost unit back, or return the played card to the hand.
3. **See if the gap closes.** A reason is shown only if the gap between the two plays shrinks clearly without it (more than 2.2 times its error, and at least 1 point and 12% of the gap). The one that closes the most comes first.

The sentences about might, ready runes and used-up units are read off the board and the rules. If no difference passes, the review says that no clear reason stands out. Winning or losing the game within a few turns is its own reason and isn't tested this way; the review adds where the winning point is scored when it's mostly one battlefield.

**A swap counts both ways.** Scoring at one battlefield is no reason when the other play scores as much at another. So whatever the other play gets of the same kind (points, points against, units lost, cards played) is taken back together with it, and the difference has to matter after both are gone. When such a reason still passes, its sentence names both sides: "You score about 1.8 points, mostly at Minefield, against 1.2 with the next best play, mostly at Sigil of the Storm."

**How often the reasons hold.** 233 suggestions from 708 fresh positions, checked again in 200 new games per play, played to the end, with and without each reason:

| | Reasons shown | Gap shrank without it | Clearly (over 1.64 times its error) |
|---|---|---|---|
| Review | 107 | 104 | 85 |
| Hints | 110 | 104 | 81 |
| Differences the test threw out | 171 | 99 | 39 |

The shares in the sentences came back within 10 points in 156 of 159 cases for the review and 145 of 159 for hints, which play far fewer games, so hints round theirs to tens. A reason was found for 60 of 88 suggestions in reviews and 74 of 145 in hints; for the rest the text says that no single thing explains it. Before swaps were counted both ways, more suggestions got a reason and nearly all of them "held", because taking away one side of a swap always closes the gap. Runes given up were tried as a reason too and dropped, because taking that away changed next to nothing. The check uses the same simulated players, so it shows that a reason matters in their games, not that a strong player would name the same one.

## Accuracy

**Win chances.** One estimate per game or a few, from fresh games, compared with who went on to win. Everyday games have the site's bot, the second style and random mistakes in them (1,111 positions). Strong games have both sides picking their plays by search, like a player who follows every hint (1,333 positions from 457 games).

| Win chance shown | Everyday: average | Actually won | Strong: average | Actually won |
|---|---|---|---|---|
| under 20% | 8% | 8% | 9% | 15% |
| 20 to 40% | 30% | 28% | 31% | 36% |
| 40 to 60% | 50% | 52% | 50% | 50% |
| 60 to 80% | 69% | 72% | 69% | 75% |
| over 80% | 91% | 93% | 90% | 90% |

The raw share of simulated games won is too sure of itself near 0% and 100%, so the shown chance is pulled a little toward even (`fair` in `review-core.js`). The amount was chosen on these same games: the average squared error went from .1479 to .1470 in everyday games and from .1850 to .1807 in strong ones. This is for 1v1 only, and it never changes a grade or a cost.

**Grades.** 52 plays, half from the bot and half picked at random, were graded the way the site does it and then compared again in 400 new simulated games.

| Grade | Plays | Cost shown | Cost on recheck | Suggested play really was better |
|---|---|---|---|---|
| Best, Close call or Good | 36 | 1 | under 1 | no cost over 10 points was missed |
| Inaccuracy | 4 | 7 | 14 | 4 of 4 |
| Mistake | 4 | 17 | 23 | 4 of 4 |
| Blunder | 8 | 37 | 40 | 8 of 8 |

Shown costs are lower than the recheck on purpose, see "Costs are pulled in a little". The recheck uses the same simulated players, so it tests the arithmetic and the luck, not whether a strong human would agree.

**The simulated players.** The third style wins about 60% of games against the second and about 67% against the site's bot. The guess at the opponent's hidden cards is right for about 26% of cards on turn 3, 32% on turn 7 and 40% on turn 11.

**Hints.** A simulated player that followed only the hints won 24 of 26 games against the site's bot, with random decks on both sides. The newer hints play no better than the first version: over 146 games between the two, they won about half. A hint takes about 2 seconds, or up to 4 on a slow device, where the first version always took about 3.5. They name one play more often instead of saying it's too close to call: in 36 of 93 fresh positions, up from 34 of 199 with the first settings. In a recheck with 300 full games each, the named play really was ahead in 31 of those 36. Two changes did that:

- They look 8 turns ahead instead of 6, which cuts the error on the gap between two plays from about 4 points to 3.
- A lead of 4 points or more counts as "leaning" even when it isn't certain. Before the change, leads like that were real 20 of 22 times. A grade in the review still needs the stronger evidence described above.

**What didn't help.** More simulated games per hint (three times as many: 48% of 46 games), and a retrained model on strong games (average squared error .1976 against .1963 for the first one; it is a little better on ordinary games, .1785 against .1819).

Measured on bot games, because there are no recorded human games to test against.

## What it can't do

- It is as strong as the simulated players. It misses long plans, bluffs and reads on a person.
- The opponent's deck is a guess from their legend, so a very unusual deck is judged less well.
- Games with three or four players stop their simulated games after about three rounds and let a second trained model say who is ahead. That was off by about 4 points on the gap between two plays, so their ranges are wider.
- Attacks are compared as "which units, where to". Rare orderings within a turn may not be tried.

## Hints

A hint is the same comparison, limited to a few seconds, from the asking player's own view.

- **Bot games:** on request by default. Settings can change it to always or off.
- **Online:** off until every player at the table has agreed, each for themselves. Everyone can see whether hints are on. Any player can turn them off for the rest of that game. Nobody is told when a hint is used or what it said.

## Where it runs

Everything runs on the player's device, in background workers, so a live game stays smooth. The last 12 reviews are kept in the browser. Nothing is uploaded.

## Files

- `review-core.js`: views, options, simulated games, comparison and grades
- `review-model.js`: the trained models, made with `tools/review-gen.js` (1v1 self-play), `tools/review-gen-many.js` (three and four players) and `tools/review-train.py`
- `review-words.js`: turns the numbers into sentences
- `review-worker.js`: the background worker
- `review.js`: records games and shares the simulated games between workers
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
