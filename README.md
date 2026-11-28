# Popfinity

An incremental bubble-popping game. A llama in a bowler hat blows bubbles; you pop one, and its shockwave pops its neighbours of the same colour, and theirs, and so on. Spend the points on a bigger machine, bubble effects and hoops.

Hand-drawn rubber-hose cartoon look. The llama and the style sheet are drawn with [klad](https://github.com/klad-app/klad); bubbles, hoops and the machine are drawn in code to match.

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

- **Pop.** Click or tap a bubble. On touch, hold to see how far its wave reaches and lift to pop; slide off to cancel.
- **Blow.** Press **Blow bubbles** for a new batch, up to the machine's capacity. Nothing refills by itself.
- **Pressure.** Low pressure blows fewer, larger bubbles; high pressure more, smaller ones.
- **Shop.** Machine tiers, bubble effects and hoops. Open only while the bubbles are at rest.
- **Hoops.** Drag them around the arena. A bubble that passes through is changed while the hoop has charges; charges refill each time you blow. Tap a paint hoop to change its colour.
- **Keys.** Arrow keys choose a bubble, Enter or Space pops it, B blows, S opens the shop, M mutes.

### Rules that never bend

- A wave from an ordinary bubble pops only bubbles of exactly its colour. It never pops a rainbow.
- A rainbow bubble's wave pops every colour in reach.
- Bombs and echoes obey the same colour rule. Lightning is not a wave: it jumps to three bubbles of any colour.
- Every bubble pops once, pays once and sounds once. A cascade always ends, and you start every one.

## Layout

```
src/config/       every tunable number
src/game/         state machine, physics, cascade queue, hoops, shop (no DOM)
src/machine/      where the arena, llama, machine and nozzles sit
src/rendering/    canvas drawing: bubbles, machine, hoops, effects
src/audio/        sample loading, shuffle bag, voice cap, mixer
src/ui/           HUD, controls, shop, settings
src/persistence/  save format and repair
tests/            rule tests and the pacing bot
art/              klad generators and drawings (art/build.sh rebuilds them)
public/           pop samples, the llama's sprites, the font
```

## Status against the specification

Done: six-bubble start, manual pops only, strict colour waves, finite cascades, pending bubbles that swell and look worried, six machine tiers with their nozzles, pressure, shop, precision, lightning, bombs, bonus, gold, rainbow, echo, magnetism, tank capacity, frenzy spent on the next cascade, hoops, recorded pops with a shuffle bag and limiter, save and reset, keyboard and touch, reduced motion, tab pause.

Not yet: giantism, prism, contagion, compression, compound rewards, last stand, rainbow catalyst, the machine modules table, drawn (rather than coded) machine art, more llama poses.

## Balance decisions

- **Machine tier costs** are 8, 140, 1,100, 8,000 and 55,000. With the specification's reference costs (8, 55, 240, 1,100, 5,500) the pacing bot finished the whole machine in about three minutes. With these it reaches tier 3 at about 3 minutes, tier 4 at about 9 and tier 6 at about 13. A person is slower than the bot; treat the numbers as a first pass.
- **Upgrade prices** scale by 2.1 per level (reference 1.65), for the same reason.
- **Colour runs.** Each nozzle blows runs of two to four bubbles of one colour that fly together, and the first six bubbles sit in two groups of three. Fully random colours gave almost no chains at six to eighteen bubbles.
- **Wave reach** is 88 px past the bubble's edge before upgrades, and shockwave adds 11% per level, capped at eight levels.
- **Frenzy** is armed at 100 heat and spent on the next cascade you start: double points and 25% more reach. Heat does not decay, so shopping costs nothing.
- **Hoops** have charges per batch so one hoop cannot convert a whole late-game batch. Slots grow with the machine: 1, 2, 2, 3, 3, 4.
- **Rainbow** is the late-game jackpot: in a dense arena one rainbow can clear most of the screen. Its chance stays at 1.2%.

## Measurements

Headless Chromium without a GPU, 1440 x 860: 60 fps with 300 bubbles drifting; a 300-bubble cascade completes without a crash at about 19 ms a frame on average and 33 ms at worst. The simulation alone takes about 0.46 ms a step at 300 bubbles. Not yet measured on a real phone.

## Credits and licences

- Pop recordings: supplied by the project owner (`public/audio`). Their redistribution licence has not been verified; check it before publishing.
- Font: Bangers, SIL Open Font License 1.1 (`public/fonts`).
- klad is source-available software used to make the drawings; it is not part of the game.
