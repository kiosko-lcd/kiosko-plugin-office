# kiosko-plugin-office

Your AI agent sessions as office workers, in pixel art or in high definition: what needs you queues at your door. Seven offices, the sun and the weather of your place in the windows. From 0.2, the office knows about your house and your work too: you at your desk (on the phone during a call, out when you are not home), the server rack blinking with your pipelines, the coffee pot with your AI quota, and a cheer when a session finishes well.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![The office, half in pixel art and half in high definition](docs/office.png)

**Two looks, one switch** (`graphics`): pixel art, which costs next to nothing to paint, or the same office in **high definition**, an illustration that moves: ink, brush strokes and the light of each lamp.

![The office in high definition](docs/hd-office.webp)

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-office`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-office
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

## Requirements

- The `agents/sessions` source from [kiosko-plugin-agents](../kiosko-plugin-agents) (each session is a person).
- Optional: `weather/current` from [kiosko-plugin-weather](../kiosko-plugin-weather) for the weather in the windows.
- Optional: your place in Kiosko's Settings, for the sun (without it, the weather reading's place, else the clock).
- Optional, each one for one thing (without the plugin, that thing is simply not shown):
  - `calls/active` from [kiosko-plugin-calls](../kiosko-plugin-calls): you on the phone.
  - `homeassistant/states` from [kiosko-plugin-homeassistant](../kiosko-plugin-homeassistant), or `switchbot/devices` from [kiosko-plugin-switchbot](../kiosko-plugin-switchbot): whether you are home.
  - `gitlab/merge-requests` from [kiosko-plugin-gitlab](../kiosko-plugin-gitlab), or `runners/runners` from [kiosko-plugin-runners](../kiosko-plugin-runners): the rack and your pipelines.
  - `usage/ccusage` from [kiosko-plugin-usage](../kiosko-plugin-usage): the coffee pot.
  - The pull requests of the celebrations need kiosko-plugin-agents 0.4.0 (the `pr` field of a session).

## What it does on your machine

- **Runs**: `git` (`git branch --show-current` in your sessions' folders, once a minute at most, and only when the labels show branches).
- **Reads** the sources `agents/sessions` and `weather/current`, and, when their plugins are installed, `calls/active`, `homeassistant/states`, `switchbot/devices`, `gitlab/merge-requests`, `runners/runners` and `usage/ccusage` (all declared in `permissions.sources`; all but the first optional). Only what each one already reads; it asks nothing of the network itself, and of Home Assistant only the people, trackers and presence or motion sensors, of SwitchBot only the motion and presence sensors.
- **Writes** `staff.json` in its own data folder: which person sits for which session, so a session keeps its person across restarts (forgotten a day after the session ends). The visit only reads it.
- **Writes** `builds.json` in its own data folder: which set of bricks each session finished while it waited, in high definition (forgotten the same way).
- **Writes** `week.json` in its own data folder: how many sessions finished their work this week (their ids only, for the pizza on Friday; a new week starts it again).
- Its own sources `office/home`, `office/rack`, `office/coffee` and `office/party` turn those readings into what the office needs (in, on a call or out; running, failed or idle; how full the pot is; who is cheering). They are read again soon after the sources they read change, and run only while an office is shown: while it is, the plugins they read keep theirs running (the usage plugin's `ccusage`, say), as they would on a tile of their own.

## Widget

### Office — `office/office`

Every session is a person in an office seen from the side, the bar of 1920×462 at one to one:

| The session | Its person |
|---|---|
| running a tool | typing at their desk |
| thinking (a prompt just in, no tool) | at their desk, hand on chin, a "…" bubble |
| stuck (silent half the source's zombie time, or three failed commands in a row) | slumped over the desk |
| asking for permission | at your door with a sheet of paper |
| asking you a question, waiting for you | at your door, a hand up |
| done, or just started | a coffee in the corner |
| finished | walks out of the door |

- **Your door** is the glass office on the right: the one waiting longest stands next to it, the rest queue behind. Their labels are amber and say what they want and for how long; they are placed first, and labels never cover each other (one that fits nowhere is left out).
- **People move only when a session changes state**: they slide to their new place with a little bob (a 1.2–3.2 s walk at 12 fps); newcomers come in through the door, those gone walk out of it.
- **Eight desks** (six desks and the meeting table). While everyone fits, a session keeps its desk on a coffee break or at your door, so the others don't move; with more than eight, the desks go to the ones at work, and what doesn't fit by the desks, the door (five places) or the coffee corner (three) is a "+N". With no sessions: an empty, quiet office (the tile says it is idle).
- **Each day its office** (Monday modern, Tuesday Nordic, Wednesday loft, Thursday retro, Friday tropical, Saturday cabin, Sunday a space station), or always the same one.
- **The light of the sun at your place**: the daytime picture blends into the night one (lamps on) as the sun goes down, with a warm tint around sunset.
- **The weather in the windows**, only inside them (a mask per office) and never on the space station: clouds, rain, snow, fog, and storms with lightning: one flash per storm, its bright frames together, storms at least 12 s apart (WCAG 2.3.1: never three flashes in a second). A dark storm by day turns some lamps on.
- **Cheap**: the office in its light and its sky is composed once per tile size and kept (a frame then costs 1–7 ms); between changes the tile redraws once a minute. Now and then a short loop plays (people typing bob a pixel, rain or snow falls, the server rack blinks), and storms flash.
- **Light on memory**: only what it paints now is decoded: today's office by day or by night (both only at dawn and dusk, or in a dark storm), its sky's mask, and the people in it (a picture each, about 240 KB); another day's office replaces it. Rain, snow and lightning are clipped to the windows, painted straight on the frame.
- **Taps** (touch screens): a tap on someone shows their session's card (project, agent, state and for how long, branch, when it started, what it is doing or asking); again, or elsewhere, hides it. The card goes after 20 s.
- **Any shape of screen**, in both looks: a bar holds one floor; anything taller, a building of them (below). Only on very small screens (a 320×240, an ESP32's 172×320), the part by your door with the queue as a list, longest waiting first: each tap shows the next one's card, then the list again.
- **Interns for subagents**: a session at its desk with subagents at work has smaller people in front of its own desk, never past its ends, so none stands by a neighbour's (never its own person; three at a desk, fewer at the meeting table; the rest a "+N" on that desk); when a subagent finishes, its intern goes back to the desk and is gone.
- **Papers and cups**: a stack of papers on the desk that grows with the tokens the session spent (steps at 1, 100 k, 500 k, 2 M and 10 M tokens) and empty cups for what it cost (at 1 cent, 1, 5 and 20 US dollars). No text, a few pixels.
- **Decorations by date** over any office: Christmas (a tree in your office, a garland over the desks; 1 December to 6 January), Halloween (pumpkins; 25 October to 1 November), New Year's Eve (confetti and streamers, with the Christmas ones; 31 December and 1 January). On the floor of your office, clear of the desks, the queue and the labels.
- **Ranks by model**: a session on a big model (Opus, Fable, a "pro"…) wears a discreet gold halo (senior); one on a small or local model (Haiku, a "mini" or "nano", Ollama, a `qwen2.5-coder:7b`…) a trainee's green lanyard (junior); the rest (Sonnet, Flash… and a model no list names, or none), nothing. Never by size: small people are the interns. If the model changes mid-session, so does the badge. The card says the model. The lists of patterns are options.
- Labels and the card use the theme's colours; each kind of agent has a colour of its own for its badge.

#### You, your house and your work (0.2)

![You on a call](docs/you-call.png)

- **You in your glass office**, at the desk on the right, behind the «You» plate: one of the sixteen people (`me`; the hoodie by default), who then never sits for a session. While an app holds your microphone (the Calls plugin), **you are on the phone**, the door shut with an «On a call» sign, and those at your door wait patiently: no raised hand, a coffee instead of a sheet held up.
- **Out**: when Home Assistant (a `person` not home, or your presence sensors off) or SwitchBot (no motion for `awayAfterMs`) says you are not home, your office is empty and dark, the plate says «out», and those waiting for you sit down by the door. Neither installed: you are always in. A call always wins.

![You are out](docs/you-out.png)

- **The rack is your pipelines** (GitLab's merge requests or your runners): green lights blinking while one runs, steady red for `rackRedMs` after one fails, off when nothing runs. Without either plugin, the rack is decor as before (some lights blinking now and then).

![Pipelines running](docs/rack-running.png) ![A pipeline failed](docs/rack-failed.png)

- **The coffee pot is your AI quota** (the Usage plugin, Claude's windows or your spending cap): it empties as you get near the limit; from `coffeeLowAt` someone at the coffee corner turns to look at it sadly, a sad face over them; past the limit, a «No coffee» sign. It fills again when the limit renews.

![The pot almost empty](docs/coffee-low.png) ![No coffee](docs/coffee-out.png)

- **Celebrations**: a session that finishes its work (ready after working at least two minutes) or opens a pull request cheers with a hand up under some confetti for two minutes: small pieces drifting down slowly, no flashes (WCAG 2.3.1). On Friday from 3 pm, if `pizzaAfter` sessions finished their work this week, **a box of pizza** on the meeting table.

![Celebration](docs/party.png) ![Pizza on Friday](docs/pizza.png)

Every one of them can be turned off, and none costs anything while its plugin isn't there. Where Kiosko runs the office in a process of its own (third-party plugins, isolated), the widget is repainted but not animated: the confetti and the rack's lights are still then, and the visit plays them.

#### A building, on anything taller than a bar

The office is as long as a bar. A monitor (Full HD, 4K), a square panel or one hung upright gets a building instead of a stretched picture or empty bands:

- **On a monitor**, the whole office, one over another. With an office for each day of the week (`office`: `weekday`), every floor is a world of its own: today's on the ground floor, the next ones over it. On top, the roof with its sky, its weather and what each world keeps there; below, when there is room, the street.
- **Square or upright**, each floor is a stretch of the same office: the coffee corner on the top one, your door on the ground one.
- **More floors, more desks**: people sit at any of them. What needs you always comes down to your door, on the ground floor.

![The building, in high definition](docs/building-hd.webp)

![The same building in pixel art](docs/building-pixel.webp)

| Square (480×480) | Upright (480×1920) |
|---|---|
| ![Square](docs/building-square.webp) | ![Upright](docs/building-upright.webp) |

#### High definition

`graphics: "hd"` paints another office with the same rules: who is where, and why, doesn't change.

![By night, in a skyscraper](docs/hd-night.webp)

- **Seven worlds**, one for each day (a skyscraper, a fjord, a brick loft, a neon arcade, a hut by the sea, a log cabin with its fire, an orbital station), each modelled and lit by day and by night, then painted: ink where one thing ends and another begins, brush strokes that follow the shapes, moonlight on the floor. Every lamp is a picture of its own: the sun comes in through the windows only under a clear sky; a desk's screen and lamp light up only when someone sits there; your office goes dark when you are out; the rack glows green or red.
- **People who move**: they type, think, wave, walk with real steps and turn around; the screens show code at work, dots while thinking, a red warning when stuck. A «?» or a «!» beside the head of whoever wants something from you.
- **They get bored**: after ten minutes at your door, or on a break, they find something to do, ten minutes each: a game console, a set of bricks, juggling, dancing with headphones, a nap on a beanbag. From nine at night to seven, only naps and the console. Now and then someone at a desk stretches.
- **Bricks to build**: six sets (a castle, a rocket, a robot, a pirate ship, a dinosaur, a lighthouse), put together brick by brick in ten minutes. Each person has theirs, and starts another the next time. Finished, it stays beside them, and goes with them to their desk, on top of the screen, when they are back at work.

![Finished sets, at your door and on the screens](docs/hd-builders.webp)

![Six sets of bricks](docs/hd-bricks.webp)


![Bored at your door](docs/hd-bored.webp)

- **An office cat**, somewhere else every quarter of an hour.
- **What it costs** (a frame; more while it rains or snows, up to twice or three times):

  | Screen | Pixel art | High definition | Memory, over pixel art |
  |---|---|---|---|
  | Bar, 1920×462 | 7 ms | 11 ms | 80 MB |
  | Full HD | 11 ms | 20 ms | 95 MB |
  | 4K | 31 ms | 72 ms | 430 MB |

  It plays its short loop (3 s at 8 fps, 4 fps at 4K) every 12 to 32 s whenever anybody could move, not only when someone types. Its pictures add 30 MB to the package, 18 of them the ones twice the size that only screens of 2560×1440 and up use. Leave it in pixel art on a small computer; each screen, and the visit, chooses its own.

Interns, papers, cups and ranks need the sessions to say how many subagents, how many tokens, what cost and which model: the fields `subagents` (a count, or a list), `tokens`, `cost` (US dollars) and `model` of a session record, all optional. [kiosko-plugin-agents](../kiosko-plugin-agents) gives them from 0.4.0, for the kinds of agent whose logs say so; never for one that doesn't, and then they don't show. The branch it doesn't give: with labels by branch, the office asks git.

![Interns, papers and cups](docs/interns.png)

![Ranks by model](docs/ranks.png)

Uses: `agents/sessions`, `office/sky` (its own, from `weather/current`), `office/types`, and its own `office/home`, `office/rack`, `office/coffee`, `office/party`.

| Option | Type | Default | |
|---|---|---|---|
| `graphics` | `pixel` \| `hd` | `"pixel"` | Pixel art (low CPU), or high definition (more CPU and memory). |
| `office` | `weekday` \| `modern` \| `nordic` \| `loft` \| `retro` \| `tropical` \| `cabin` \| `space` | `"weekday"` | Office. One for each day of the week, or always the same one. |
| `labels` | `agent` \| `branch` \| `state` \| `none` | `"agent"` | Labels. The project over each head and under it the agent, the branch or what it is doing; none for privacy. Whoever is at your door always says what they want and for how long. |
| `groupBy` | `type` \| `project` \| `none` | `"type"` | Side by side at the desks: the same kind of agent, the same project, or as they arrive. |
| `you` | text | `""` | Name on your office. Empty: "You". |
| `showYou` | boolean | `true` | You at the desk of your glass office, on the phone during a call, out when you are not home. Off: an empty office, as before. |
| `me` | one of the sixteen | `"hoodie"` | Who you are: that person sits at your desk and never for a session. |
| `showCall` | boolean | `true` | On the phone, with a sign on the door, while an app holds your microphone (the Calls plugin). |
| `presence` | `auto` \| `homeassistant` \| `switchbot` \| `off` | `"auto"` | Whether you are home. Automatic: Home Assistant if it says, else SwitchBot. Off, or neither installed: always in. |
| `presenceFilter` | list | `""` | Your presence sensors: names or ids with `*` and `!`. Empty: every person in Home Assistant (home if any is), every SwitchBot motion or presence sensor. |
| `awayAfterMs` | duration | 30 min | With SwitchBot: out after this long without motion (5 min to 8 h). |
| `rack` | `auto` \| `gitlab` \| `runners` \| `off` | `"auto"` | Where the rack's lights come from. Automatic: GitLab and your runners, whichever is installed. Off: decor. |
| `rackRedMs` | duration | 15 min | How long the rack stays red after a pipeline fails (1 min to 4 h). |
| `showCoffee` | boolean | `true` | The coffee pot as your AI quota (the Usage plugin). |
| `coffeeLowAt` | integer | `85` | From this percentage of the limit, the pot is nearly empty and someone looks at it sadly (50 to 99). |
| `showParty` | boolean | `true` | Confetti when a session finishes well, pizza on Friday. |
| `pizzaAfter` | integer | `15` | Sessions finished in the week for the pizza on Friday from 3 pm. 0: never. |
| `showDaylight` | boolean | `true` | Light by the sun at your place. Off: always daytime. |
| `showWeather` | boolean | `true` | Weather in the windows (from the Weather plugin). |
| `showLightning` | boolean | `true` | Lightning in storms. |
| `showInterns` | boolean | `true` | Subagents as interns. |
| `showDeskStuff` | boolean | `true` | Papers (tokens) and cups (cost) on the desks. |
| `showRanks` | boolean | `true` | Ranks by model: a halo for seniors, a lanyard for juniors. |
| `seniorModels` | text | `"opus, fable, pro, ultra, max"` | Senior models, comma-separated: a word of the model's name (`pro` matches `gemini-3-pro`, not `prompt`), or a pattern with `*`. |
| `juniorModels` | text | `"haiku, mini, nano, lite, small, ollama, local, llama*, gemma*, phi*, *:*b"` | Junior models, the same way. A model in neither list, or none, is normal. |
| `decorations` | `auto` \| `off` \| `christmas` \| `halloween` \| `newyear` | `"auto"` | Decorations by date, none, or always one of them. |
| `personByProject` | boolean | `false` | The same person for the same project. Off: each session keeps the person it got while it lives. |
| `projects` | list | `[]` | Which sessions come to the office. Empty: all. Names or patterns of project, repository or folder: `*` matches anything, a leading `!` leaves out. |
| `agents` | list | `[]` | Settings by kind of agent (below). |

Each line of `agents` is for a kind of agent: its provider id as the sessions give it (`claude`, `agy` for Antigravity, `codex`, `gemini`, `qwen`, `kimi`, `opencode`… any text; the editor offers the ones it knows and the ones it has seen), or `*` for every one not listed:

| Field | | |
|---|---|---|
| `type` | text | The kind of agent, or `*`. |
| `hide` | boolean | Leave its sessions out of the office. |
| `name` | text | The name its labels show. Empty: its usual one (an unknown kind: its id). |
| `color` | colour | Its badge's colour. Empty: its usual one (an unknown kind: one from its id, always the same). |
| `people` | list of the sixteen | Who may sit for it. Empty: anyone; one: always that person. |
| `zone` | `mixed` \| `island` | Its own island of desks, or mixed with the rest. |

A session keeps its person while it lives, and across restarts.

All options and texts are in English, Spanish, German and Chinese (Traditional and Simplified). In Simplified Chinese the sample office uses agents offered in mainland China.

## Interlude

### A visit to the office — `office/visit`

Now and then, the office full screen for a minute: the same office as the widget, with your sessions at work in a loop (people typing, the rain or the snow in the windows, the rack's lights: your pipelines', you at your desk or on the phone, the coffee pot, the confetti of a celebration) and, in a storm, a flash of lightning now and then (one per strike, strikes at least 6 s apart: WCAG 2.3.1). Add it in Kiosko → Screens → Interludes; **every 5 minutes for 1 minute** is `everyMs: 300000`, `maxSeconds: 60`.

![A visit to the office](docs/visit.jpg)

- 6 frames a second, each painted when it is asked for from the scene of the moment it starts (only the clock moves on: the time at your door counts up). Nothing else is kept.
- The same people as on the widget (it reads the widget's `staff.json`; someone new gets the person the widget would give them).
- On a small screen, the part by your door with the queue as a list, as the widget.
- **It stays away when nobody is in** (no session, or all hidden or filtered out), unless `showEmpty` is on. **Someone at your door is no reason to stay away**: unlike the games of other plugins, which step aside when a session waits for a permission, the visit shows them there, amber, with what they want and for how long.

Options: those of the widget (to set the visit apart from it: another office, other labels, other projects…), and:

| Option | Type | Default | |
|---|---|---|---|
| `showEmpty` | boolean | `false` | Also when nobody is in. Off: with no session in the office, the visit doesn't interrupt the screen. |

## Pictures

| | |
|---|---|
| Every office of the week | [Monday](docs/days/1-modern.png) · [Tuesday](docs/days/2-nordic.png) · [Wednesday](docs/days/3-loft.png) · [Thursday](docs/days/4-retro.png) · [Friday](docs/days/5-tropical.png) · [Saturday](docs/days/6-cabin.png) · [Sunday](docs/days/7-space.png) |
| High definition, the week | [Monday](docs/days/hd-1-modern.webp) ([night](docs/days/hd-1-modern-night.webp)) · [Tuesday](docs/days/hd-2-nordic.webp) ([night](docs/days/hd-2-nordic-night.webp)) · [Wednesday](docs/days/hd-3-loft.webp) ([night](docs/days/hd-3-loft-night.webp)) · [Thursday](docs/days/hd-4-retro.webp) ([night](docs/days/hd-4-retro-night.webp)) · [Friday](docs/days/hd-5-tropical.webp) ([night](docs/days/hd-5-tropical-night.webp)) · [Saturday](docs/days/hd-6-cabin.webp) ([night](docs/days/hd-6-cabin-night.webp)) · [Sunday](docs/days/hd-7-space.webp) ([night](docs/days/hd-7-space-night.webp)) |
| High definition, more | [Christmas](docs/hd-christmas.webp) · [rain](docs/hd-rain.webp) |
| Light | [night](docs/night.png) · [sunset](docs/sunset.png) |
| Weather | [rain](docs/rain.png) · [snow](docs/snow.png) · [fog](docs/fog.png) · [storm](docs/storm.png) |
| Other shapes | [monitor](docs/building-hd.webp) · [monitor, pixel art](docs/building-pixel.webp) · [square](docs/building-square.webp) · [upright](docs/building-upright.webp) |
| Small screens | [320×240](docs/door.png) · [172×320](docs/door-esp32.png) |
| Labels with branches | [labels-branch](docs/labels-branch.png) |
| Decorations | [Christmas](docs/deco-christmas.png) · [Halloween](docs/deco-halloween.png) · [New Year's Eve](docs/deco-newyear.png) |
| You, your house and your work | [on a call](docs/you-call.png) · [out](docs/you-out.png) · [rack running](docs/rack-running.png) · [rack red](docs/rack-failed.png) · [coffee low](docs/coffee-low.png) · [no coffee](docs/coffee-out.png) · [celebration](docs/party.png) · [pizza](docs/pizza.png) |
| The visit (interlude) | [video](docs/visit.webm) · [still](docs/visit.jpg) |

![Storm](docs/storm.png)

They are painted by Kiosko's own compositor with the sample office (made-up sessions, and made-up readings of the calls, Home Assistant, GitLab and usage plugins) in Madrid: `node --conditions=source scripts/screenshots.ts`; the visit's, by `scripts/visit-preview.ts` (frames, then `ffmpeg` to WebM); the other shapes of screen, by `scripts/sizes.ts`.

## Art

The high definition office was modelled, lit and rendered by this plugin's own code (`scripts/hd/`: a modelling kit and a path tracer in JavaScript, nothing else), into `assets/hd/`.

Pixel art: the offices, the people and the decorations were **generated with AI** (Google Gemini's image model), then cut and reduced to a palette by `scripts/prepare-art.py` and `scripts/prepare-deco.py`; the two poses of 0.2 (on the phone, sitting and waiting) and the pizza box by `scripts/prepare-extra.py`, from the sheets and prompts in `scripts/extra/`. See [NOTICE](NOTICE).

## Development

```sh
npm install
npm test          # node:test
npm run check     # TypeScript
npm run build     # dist/index.js, what Kiosko loads
```

To try it in a running Kiosko without publishing: `kiosko plugins link .` and restart Kiosko.

## License

MIT
