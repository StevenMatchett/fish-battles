# How the maps are designed

What makes a shooter map good, boiled down from talks, papers and articles by people who build them, and what each point turned into in **Haut-Merle** (`shared/map_weir.js`), the map of the *Upstream* campaign. The place, its people, the story and the Drowned are invented; only general principles are borrowed.

**How far to trust this.** Many of the articles could not be opened from the machine this was written on, so for most of them I had only the parts a web search shows. The one I read in full is a set of notes on Michael Booth's 2009 talk about co-op pacing. Treat the numbers as starting points: what settled them here was the bot playthroughs in `server/sim-test.js`, not the sources.

## 1. The shape of a fight

| Principle | In Haut-Merle |
|---|---|
| **Two or more ways in, and a way out.** A spot with one entrance is either impossible to lose or impossible to leave. | Every holdout has two or three entrances that cannot all be watched from one place. The school has doors on four sides; the church has a great door and one on each flank. |
| **No spot that beats every other.** Strong cover needs a weakness: a blind side, a long walk to ammunition, or an enemy made for it. | The upper floors see far but have one staircase. The weir's crest is high and long, and the Drowned climb it from both ends and from the lake. |
| **Cover within a sprint of the last cover.** Longer gaps feel like a mistake the map made for you. | Walls, crates and carts every 5 to 8 m on the open ground. |
| **Loops, not dead ends.** People should be able to fall back without turning round. | At least two routes join each pair of holdouts, and they meet again: lane or boathouse, street or back garden. |
| **Know where danger comes from.** Surprise is fair once you could have worked it out. | They only come out of water. Each holdout has water on two or three sides, and you can see it from the door. |
| **Let people read the arena first.** A few quiet seconds before the fight are worth more than a clever ambush. | Nothing starts until somebody works the winch, the exchange, the rope, the pump or a wheel. The players choose when. |

## 2. The shape of the journey

- **A goal you can see from the start.** Every crossing gives the same long view up the river to the weir, a little closer each time. You never need the map to know which way is on.
- **Every place a different place.** Open quay, a house with many doors, a tall stone church, a two-storey mill, a long high wall. The same enemies ask a new question in each.
- **Crossing back and forth.** The route weaves over the river three times, so a small map holds a long walk and you look back at ground you have already won.
- **Gates that open once.** What is ahead stays shut until the holdout is won, so nobody is lost and nobody is left behind. `sim-test.js` proves that nothing can be skipped, jumped or swum round.

## 3. The shape of the evening

The co-op pacing talk describes a cycle: build up, hold the peak for a few seconds, let it fade, then rest for half a minute or more. It changes *how often* things come rather than how tough each one is. The campaign follows that:

| Beat | What happens | Why |
|---|---|---|
| **Go** | A few sleepers on the way, shops, papers to read. | Spend scrap, reload, wonder what happened here. |
| **Start** | Someone works the device. A voice on the telephone. | The group agrees that it is ready. |
| **Hold** | Pressure in surges, with short lulls. Progress stops if nobody is inside, or if too many of *them* are. | Staying is the job. Camping somewhere else does not work. |
| **Won** | The rest go quiet, the fallen return, the way opens. | Relief is what makes the next climb feel steep. |

Losing a holdout costs one of three tries and sends everyone back to the last gate, not to the start.

## 4. New enemies, one question at a time

A special enemy earns its place by breaking a habit. Each is met alone before it is mixed with others, and each can be told apart by its outline alone, in the dark.

| Who | Outline | The habit it breaks | The answer |
|---|---|---|---|
| Wader, Eel, Barge | the three from Night Tide | (the basics) | shoot, turn, focus fire |
| **Creel** | a great basket on its back | fighting up close | burst it from a distance, or with a grenade |
| **Lamplighter** | cape and a cold lamp, with a ring on the ground | shooting whatever is nearest | put the lamp out first: it shields all the others |
| **Dredger** | rusty bucket, shovel | standing still | move off the mud it throws |
| **The Keeper** | hat, long coat, a sluice wheel on her back | everything so far, together | lamps out when she sinks, then all guns on her |

## 5. A story that is found, not told

The strongest advice on storytelling in games is to leave evidence and let players draw the conclusion. So:

- **One small, human cause.** Engineers flooded a valley. The village was reported empty. It was not, and nobody rang the bell. (Low country in Normandy really was flooded on purpose in the war. This village and these people are made up.)
- **The work is the plot.** Each device undoes a piece of the mistake: the bridge nobody could cross, the telephone nobody answered, the bell nobody rang, the pumps, the gates.
- **The twist is in plain sight.** The voice on the telephone thinks it is still the ninth, has water on the line and cannot manage the stairs. The cabin at the end has the tide mark over its door and a cut wire. Nobody ever explains it.
- **You can ignore all of it.** Lines are short, papers are optional, and the panel at the top left always says in plain words what to do next.

## 6. Checks that keep it honest

`npm run sim:hedgerow` fails if any point cannot be reached, if a gate can be skipped, if water traps anyone, or if a campaign played by bots never comes to an end. It prints whether they won, which is how the difficulty was set: four bots win on normal in about ten minutes.

## Sources

Pacing and co-op
- [Notes on Booth's 2009 talk on co-op AI systems](https://github.com/almajd3713/game-ai-guide/blob/main/research/notes/booth-2009-l4d-ai-systems.md) (read in full), and [the slides](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf)
- [Replayable cooperative game design, GDC 2009](https://cdn.fastly.steamstatic.com/apps/valve/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead.pdf)
- [Director scripts, Valve developer wiki](https://developer.valvesoftware.com/wiki/Left_4_Dead_2/Scripting/Director_Scripts)
- [Building a pacing structure](https://www.gamedeveloper.com/design/gameplay-fundamentals-revisited-part-2-building-a-pacing-structure) and [Examining game pace](https://www.gamedeveloper.com/design/examining-game-pace-how-single-player-levels-tick)

Layout and cover
- [Good FPS map design](https://critpoints.net/2018/02/18/good-fps-map-design/)
- [Anatomy of a combat zone](https://www.gamedeveloper.com/design/anatomy-of-a-combat-zone), [Level design for combat](https://gamedeveloper.com/design/level-design-for-combat), [Practical guide on first-person level design](https://gamedeveloper.com/design/practical-guide-on-first-person-level-design), [Analyzing level layouts](https://gamedeveloper.com/design/analyzing-level-layouts-to-improve-level-design-in-competitive-fps)
- [Mike Barclay's level design guidelines](https://mikebarclay.co.uk/my-level-design-guidelines/), [The Level Design Book on cover](https://book.leveldesignbook.com/process/combat/cover)
- [Ken Hullett's dissertation on level design patterns](https://users.soe.ucsc.edu/~ejw/dissertations/Ken-Hullett-dissertation.pdf)

Enemies, story, history
- [Enemy AI design in The Division](https://www.gamedeveloper.com/design/enemy-ai-design-in-tom-clancy-s-the-division)
- [What Happened Here? Environmental storytelling](https://slidetodoc.com/level-design-workshop-what-happened-here-environmental-storytelling/)
- [D-Day Overlord](https://www.dday-overlord.com/?p=138533) and [Warfare History Network](https://warfarehistorynetwork.com/article/elite-paratroop-units-clashed-at-carentan/) on the flooded valleys
