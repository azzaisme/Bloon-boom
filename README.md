# Popfinity

An incremental bubble-popping game. A llama in a bowler hat blows bubbles in from the left; a breeze carries them to a spike wall on the right, which always pops them. The longer a bubble lives, the more it pays, so you lay out fans, planks, whirlpools, portals and hoops to send bubbles the long way round. Pops spread to neighbours of the same colour, so bunches go off in chains.

Hand-drawn rubber-hose cartoon look (the llama wears the same face as the bubbles: tall pie eyes and a small lopsided smile), drawn with [klad](https://github.com/klad-app/klad): the llama, every bubble shape in every colour, coins, spikes, gadgets, hoops, the machine and the buttons come from klad drawings in `art/`. Every button is a klad picture in each of its states (resting, hovered, pressed, greyed out), stretched by its middle to fit its label. Everything with a face wears the same one, first drawn on the cactus (two tall ink eyes and a small flat mouth): it is a pair of klad drawings the game lays over each gadget, so they all match and all blink, each on its own beat. The sun is the one exception, because it is the villain: all sugar while it is calm (pie eyes, a wide smile, a swaying dance), then a smirk under heavy lids as its grudge fills, then it turns orange, sprouts flames for rays, grows a mouthful of pointed teeth, leans in over the bubbles and cackles through its tantrum. Every gadget also has a small silly move of its own while it waits: the duck bobs, the toaster pops, the cat tilts its head, the gnome rocks from foot to foot. Each part of the machine shows its job: a fan and gusts for air, a tank of suds for soap, a wheel of wands, a pressure porthole, an atom of bubbles. Bubbles are drawn as soap film: a clear middle, colour gathering at the edge, an oily sheen, and a pop that snaps into a ring of mist and drops. The backdrop is a bright day made of klad drawings too: a grinning sun with turning rays, clouds that drift across, two rows of green hills, a grassy bank with suds, grass and flowers. Every so often a gust crosses: puffs of wind sweep the sky, the clouds hurry and the grass leans (looks only; the breeze that carries the bubbles is steady). With reduced motion the scene holds still. The game's own code paints only effects (waves, bursts, bolts, glows, score numbers), the sky's gradient and the film grain.

## Run it

```sh
npm install
npm run dev        # play at the address it prints
npm test           # rule tests, plus a bot that prints the pacing
npm run build      # static build in dist/, for any static host or itch.io
npm run preview    # serve the build
```

Add `?debug` to the address for a frame-rate readout.

## How to play

- **Blow.** Hold **Hold to blow** (or B) and bubbles stream out until you let go or the machine is full. Each machine also blows by itself, from half a bubble a second up to 16, while it has room; the first wand does nothing alone. Every bubble wears what it is worth right now, and the number jumps each time its value steps up.
- **The breeze and the wall.** Every bubble drifts right and pops at the spike wall. Its points grow with its age (ripe bubbles glow), and the breeze pushes an old bubble harder, so every path ends.
- **Coins.** A popped bubble drops a coin worth its points; it falls to the floor of the arena. Sweep the pointer or a finger along the floor to collect (or press C). Only collected coins can be spent; coins left lying are kept in the save. A crowded floor merges coins, never loses them.
- **Colours.** You start with clear bubbles, worth 1. Cyan, mint, purple, amber and rose are bought in that order in the shop, and each is worth twice the one before (2, 4, 8, 16, 32). The nozzles blow every colour you own; a rainbow pays like your best colour; the paint hoop paints only colours you own.
- **Chains.** A pop sends a wave that pops neighbours of the same colour. Pops close together in time build one chain and a multiplier.
- **Gadgets.** Fan, bumper, plank, cactus, whirlpool, sun lamp, cold patch, portal. Drag them anywhere; tap a fan or plank to turn it. The machine sets how many can be out at once; the rest are put away in the shop.
- **Hoops.** Twelve of them, upright across the breeze. A bubble that flies through is changed while the hoop has charges; charges refill each time you blow. Tap the paint hoop to change its colour.
- **Power bubbles** have the shape of their power: gem (x15), star (x4), bomb (bigger wave), bolt (jumps to three), heart (ripens what is in reach), twin (pops into two), alarm clock (ripens three times as fast), horseshoe magnet (drags its colour along), ghost (passes the wall once), and the striped rainbow (pops every colour).
- **Spikes.** The spike wall is upgraded like the machine: wooden stakes, iron spikes, saw teeth, golden spikes, diamond spikes. Each set pays more for every bubble the wall pops (x1, x1.5, x2.5, x4, x6) and needs the machine one step below it.
- **Shop.** Eight machines, four sets of spikes and 68 other things: 5 colours, 10 bubble types, 23 gadgets, 12 hoops and 18 boosts. 80 unlockables in all. Ten of the gadgets are silly on purpose: a rubber duck that squeezes bubbles bigger (a bigger pop), a trampoline, a banana peel bubbles slip on, a cat that bats them about (and now and then pops one), a toaster that pops them up riper, a hair dryer whose hot air ripens, a whoopee cushion that blows everything outwards, a piggy bank that pays a coin per bump, a disco ball that changes their colour and a garden gnome who claps so bubbles near him pay more. A gadget can be bought again for another one to place (up to six fans, dumb fans, bumpers and planks, four of most others, three portals), and a machine has room for 6 gadgets at first and 48 at the top. The dumb fan swings its head by itself and blows wherever it is looking. Gadgets stand on a grid of 12 by 6 squares across the arena, one to a square; while one is carried the free squares are marked, so a layout is something to plan; the count is in the top bar. The Shop button and each tab carry a number: how many things there you can buy right now. A bar under the points fills towards the cheapest thing on offer, and the bottom bar names it.
- **Levelled boosts.** Richer soap raises what every bubble is worth, 25% a level for 25 levels. Bellows makes the machine blow more a second, Hot hands fills the Heat bar faster, Gem polish makes gems and stars pay more, Grand finale grows the chain bonus, Lucky giant and Fat giant make jackpots commoner and bigger, Wild frenzy makes a frenzy pay more.
- **Coin magnet.** A boost: coins that have lain on the floor for 6, 3 or 1 seconds fly to you by themselves.
- **Jackpot bubbles.** About one bubble in 220 from a machine is a giant with a crown of gold rays that pays 50 times over.
- **Chain bonus.** A chain of 10 or more pays on top when it ends: 1% of what it earned for every pop, up to double, in one coin.
- **The sun is out to get you.** From the second machine on, the sun keeps a grudge. Its meter in the top bar fills as you earn; when it is full the sun warns you for a couple of seconds and then throws a tantrum: a gale that blows every bubble off its path, against the breeze, a sunburn that pops the ripest bubbles for nothing (an umbrella shades the ones under it), a crow that steals coins off the ground (a scarecrow keeps it away), or a gadget put to sleep until you tap it. A bubble left ripe too long goes red and then pops as a dud that pays nothing. Losses only ever hit bubbles in the air, coins on the ground or a stake you agreed to; machines and unlocks are never taken.
- **Gambling.** All of it is in points you earned in the game, every stake is capped and the odds are printed on the card. After a tantrum the sun offers a pull on its slot machine, a klad cabinet that pops up over the arena: the stake flies in from your points, the lever drops, three reels stop one by one, and then either the winnings pour out of the tray into your points while the sun sulks, or three grinning suns come up and the coins are swept off to the sun, which cackles. The coin flip and the dare move coins between your points and the sun in the same way. The stake is a quarter of your points, for double (30%), triple (10%), half again (10%), nothing (35%), your stake back with a gadget put to sleep (10%) or your stake back and a soap star (5%); pulling also calms the grudge. Now and then the sun dares you to pop a number of bubbles in time for three times a stake. A big pop may offer double or nothing on a coin, up to five flips. One bubble in fifty is a mystery bubble worth either nothing or twenty times as much. Two gadgets gamble for you: a slot machine that usually trims a bubble and sometimes pays five times, and a die that rolls each bubble's worth from nothing to double. From the third machine, starting over can carry a bet: stake up to five soap stars that the next run reaches the same machine within eight minutes.
- **Soap stars.** From the Bubble Generator on, the Machine tab offers to start over. Points, machines and unlocks go; you keep soap stars, the cube root of the run's points over 250,000, and each star makes every bubble pay 5% more for good.
- **Levelled specials.** Each special bubble has five levels: every level makes it 15% commoner and its power stronger (a bolt jumps to one more bubble, a bomb reaches further, a gem pays more).
- **Late machines.** Three machines past the Quantum Bubbler keep its eight nozzles and each change a rule: the Bubble Foundry's bubbles are born ripened, the Star Forge doubles how high a chain's multiplier climbs, the Infinity Bubbler makes giants three times as common and fills the Heat bar twice as fast. Each bolts a medal onto the machine.
- **Goals.** 31 achievements (pops, chains, single bubbles, points, machines, giants, unlocks, starting over) each pay 1 to 3 soap stars the first time, with a note sliding in. They are listed in the ★ tab, nearest first.
- **Star perks.** The ★ tab is open from the start. Stars buy perks that last through every run: start with a machine already built, with colours unlocked or with points in hand; bubbles that ripen faster; a helper that buys the cheapest boost by itself; commoner giants; stars that count for more. A star spent stops adding to pay, so each perk is a trade.
- **Feel.** The points roll up, picked-up coins fly to them as a number, a jackpot or a chain of 20 or more gets a beat of slow motion, and the rare moments get a banner.
- **Tutorial.** A new player starts in a practice round of nine steps, in a sandbox that is never saved. Any step can be skipped, and Settings has **Play tutorial** to run it again.
- **Landscape.** The game is always played in landscape. On a screen held upright the whole page is turned on its side, so turn the phone; short screens get tighter top and bottom bars.
- **Keys.** Arrow keys choose a bubble, Enter or Space pops it, B blows, C collects coins, S opens the shop, M mutes.

### Rules that never bend

- A bubble that reaches the right side pops. Only a ghost passes, and only once.
- No bubble lives past 70 seconds: whirlpool time and portal trips are limited per bubble.
- A wave from an ordinary bubble pops only bubbles of exactly its colour. It never pops a rainbow.
- A rainbow bubble's wave pops every colour in reach.
- Bombs and echoes obey the same colour rule. Lightning is not a wave: it jumps to three bubbles of any colour.
- Every bubble pops once, pays once and sounds once.

## Layout

```
src/config/       every tunable number
src/game/         physics, breeze, gadgets, chain queue, unlocks (no DOM)
src/machine/      where the arena, llama, machine and nozzles sit
src/rendering/    canvas drawing: shaped bubbles, machine, gadgets, effects
src/tutorial/     the practice round's steps
src/audio/        sample loading, shuffle bag, voice cap, mixer
src/ui/           HUD, controls, shop, settings
src/persistence/  save format and repair
src/platform/     the OpenGame SDK: ready, pause, mute, achievements, leaderboards
tests/            rule tests, the tutorial run-through and the pacing bot
art/              klad generators and drawings: kit.py (brush helpers), sprites.py (the game's sheets and buttons), cut.py (slices the buttons),
                  style_test.py (style sheet and llama); art/build.sh rebuilds everything
public/           pop samples, the sprite sheets klad exported, the font
```

## Status against the specification

The game has moved on from the specification's "pop one, watch the cascade" loop to a flow game: bubbles cross the arena, the right wall always pops them, and age is value. Kept from the specification: strict colour waves, six machines with their nozzles, pressure, precision, lightning, bombs, bonus, gold, rainbow, echo, magnetism, tank capacity, frenzy, recorded pops with a shuffle bag and limiter, save and reset, keyboard and touch, reduced motion, tab pause.

Not done: giantism, prism, contagion, compression, compound rewards, last stand, rainbow catalyst, more llama poses, moving parts on the machine (its gauge and wheels are now still drawings).

## Balance decisions

- **Ripening.** A bubble is worth 1 + 0.25 x its age in seconds, up to x12 (x42 with Patience). A plain crossing takes about nine seconds.
- **Every loop ends.** The breeze grows 4% stronger per second a bubble has lived; a bubble gets nine seconds of whirlpool and two portal trips in its life; at 70 seconds it pops where it is.
- **No popping by hand.** Pins were tried and dropped: once spikes were upgraded, letting the wall pop a bubble paid as much as popping it yourself. The player blows, lays out gadgets and collects.
- **Prices** rise with the machine a thing arrives with (x1.5, x4, x14, x35, x90, x200 on the base price), and levels cost x2.1 each. Machines cost 60, 2,500, 60,000, 500,000 and 6,000,000; spikes 300, 25,000, 700,000 and 15,000,000.
- **Pacing.** A bot that blows whenever it can, sweeps up coins twice a second, buys the cheapest thing and never moves a gadget reaches the machines at about 1, 4, 9, 17, 32, 52, 76 and 128 minutes, each machine taking longer than the last (the middle of five runs). About one run in six the bot gets a poor layout at the fifth machine and sits there for over an hour, spending on dear extras before the next machine; this was already so before the sun's tantrums were added. Prices climb steeply by machine because each new colour doubles what a bubble is worth. A player who builds paths earns more per bubble; a player who idles earns nothing. First pass: not tuned with people.
- **Colour runs.** Each nozzle blows runs of two to four bubbles of one colour that fly together, so a batch has groups to aim at.
- **Hoops** have charges per batch so one hoop cannot convert a whole late batch.
- **Old saves** (version 1) keep their points, machine and statistics; their upgrades and hoops belonged to the old rules and are dropped.

## Measurements

Headless Chromium without a GPU, 1280 x 760: 60 fps with 150 bubbles and twelve gadgets out. Not measured on a real phone, and the 300-bubble worst case has not been re-measured since the rules changed.

## Credits and licences

- Pop recordings (`public/audio`): cut from "Soap bubbles pop" on Pixabay (https://pixabay.com/sound-effects/film-special-effects-soap-bubbles-pop-96873/), used under the Pixabay Content License, which allows use in a game without attribution.
- Font: Bangers, SIL Open Font License 1.1 (`public/fonts`).
- klad is source-available software used to make the drawings; it is not part of the game.

## Menu and settings

The game opens on a menu (Play or Continue, Tutorial, Settings). The gear in the top bar opens the settings page, which also leads back to the menu. Both pages pause the game. `?play` in the address skips the menu.

## OpenGame

The game talks to [OpenGame](https://opengame.io) through `@opengamehq/sdk` in `src/platform/opengame.ts`: it says when it is ready, pauses and mutes when the host asks, unlocks its 31 goals as platform achievements, posts two leaderboards (longest chain, biggest bubble) and reports machines built and fresh starts. `opengame.json` declares the achievements and boards. Every call is wrapped so the game plays the same anywhere else (itch.io, a local build), where the SDK does nothing.

## itch.io

`.github/workflows/itch.yml` tests, builds and pushes `dist/` to itch.io with butler on every push to `main`, or by hand from the Actions tab. It needs two repository secrets: `ITCH_KEY` (an itch.io API key) and `ITCH_URL` (the page address, `https://<user>.itch.io/<game>`, or `<user>/<game>`). The build goes to the `html5` channel.

On the itch page: kind of project "HTML", tick "This file will be played in the browser" on the uploaded build, viewport 1280 x 720, and switch on the fullscreen button and "Mobile friendly" (landscape).

Art for the page is in `itch/`: `cover.png` (630 x 500, with a 2x copy), `banner.png` (1920 x 480), four screenshots, three GIFs (blowing and collecting, chains, the menu) and `banner.gif`, a looping 960 x 240 banner; every GIF is under 3 MB. It is put together from the game's own klad drawings by `art/itch/art.html`; `node art/itch/render.cjs` renders it again and `node art/itch/gifs.cjs` records the GIFs (both need Playwright and a running `npm run preview`; the GIFs also need ffmpeg).
