# kiosko-plugin-office

Your AI agent sessions as office workers in pixel art: what needs you queues at your door. Seven offices, the sun and the weather of your place in the windows.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![Office](docs/office.png)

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

## What it does on your machine

- **Runs**: `git` (`git branch --show-current` in your sessions' folders, once a minute at most, and only when the labels show branches).
- **Reads** the sources `agents/sessions` and `weather/current` (declared in `permissions.sources`). It asks nothing of the network itself.
- **Writes** `staff.json` in its own data folder: which person sits for which session, so a session keeps its person across restarts (forgotten a day after the session ends). The visit only reads it.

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
- **Small screens** (a 320×240, an ESP32's 172×320, anything narrow): the part by your door, with the queue as a list, longest waiting first. Each tap shows the next one's card, then the list again.
- **Interns for subagents**: a session at its desk with subagents at work has smaller people in front of its own desk, never past its ends, so none stands by a neighbour's (never its own person; three at a desk, fewer at the meeting table; the rest a "+N" on that desk); when a subagent finishes, its intern goes back to the desk and is gone.
- **Papers and cups**: a stack of papers on the desk that grows with the tokens the session spent (steps at 1, 100 k, 500 k, 2 M and 10 M tokens) and empty cups for what it cost (at 1 cent, 1, 5 and 20 US dollars). No text, a few pixels.
- **Decorations by date** over any office: Christmas (a tree in your office, a garland over the desks; 1 December to 6 January), Halloween (pumpkins; 25 October to 1 November), New Year's Eve (confetti and streamers, with the Christmas ones; 31 December and 1 January). On the floor of your office, clear of the desks, the queue and the labels.
- **Ranks by model**: a session on a big model (Opus, Fable, a "pro"…) wears a discreet gold halo (senior); one on a small or local model (Haiku, a "mini" or "nano", Ollama, a `qwen2.5-coder:7b`…) a trainee's green lanyard (junior); the rest (Sonnet, Flash… and a model no list names, or none), nothing. Never by size: small people are the interns. If the model changes mid-session, so does the badge. The card says the model. The lists of patterns are options.
- Labels and the card use the theme's colours; each kind of agent has a colour of its own for its badge.

Interns, papers, cups and ranks need the sessions to say how many subagents, how many tokens, what cost and which model: the fields `subagents` (a count, or a list), `tokens`, `cost` (US dollars) and `model` of a session record, all optional. [kiosko-plugin-agents](../kiosko-plugin-agents) gives them from 0.4.0, for the kinds of agent whose logs say so; never for one that doesn't, and then they don't show. The branch it doesn't give: with labels by branch, the office asks git.

![Interns, papers and cups](docs/interns.png)

![Ranks by model](docs/ranks.png)

Uses: `agents/sessions`, `office/sky` (its own, from `weather/current`), `office/types`.

| Option | Type | Default | |
|---|---|---|---|
| `office` | `weekday` \| `modern` \| `nordic` \| `loft` \| `retro` \| `tropical` \| `cabin` \| `space` | `"weekday"` | Office. One for each day of the week, or always the same one. |
| `labels` | `agent` \| `branch` \| `state` \| `none` | `"agent"` | Labels. The project over each head and under it the agent, the branch or what it is doing; none for privacy. Whoever is at your door always says what they want and for how long. |
| `groupBy` | `type` \| `project` \| `none` | `"type"` | Side by side at the desks: the same kind of agent, the same project, or as they arrive. |
| `you` | text | `""` | Name on your office. Empty: "You". |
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

Now and then, the office full screen for a minute: the same office as the widget, with your sessions at work in a loop (people typing, the rain or the snow in the windows, the rack's lights) and, in a storm, a flash of lightning now and then (one per strike, strikes at least 6 s apart: WCAG 2.3.1). Add it in Kiosko → Screens → Interludes; **every 5 minutes for 1 minute** is `everyMs: 300000`, `maxSeconds: 60`.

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
| Light | [night](docs/night.png) · [sunset](docs/sunset.png) |
| Weather | [rain](docs/rain.png) · [snow](docs/snow.png) · [fog](docs/fog.png) · [storm](docs/storm.png) |
| Small screens | [320×240](docs/door.png) · [172×320](docs/door-esp32.png) |
| Labels with branches | [labels-branch](docs/labels-branch.png) |
| Decorations | [Christmas](docs/deco-christmas.png) · [Halloween](docs/deco-halloween.png) · [New Year's Eve](docs/deco-newyear.png) |
| The visit (interlude) | [video](docs/visit.webm) · [still](docs/visit.jpg) |

![Storm](docs/storm.png)

They are painted by Kiosko's own compositor with the sample office (made-up sessions) in Madrid: `node --conditions=source scripts/screenshots.ts`; the visit's, by `scripts/visit-preview.ts` (frames, then `ffmpeg` to WebM).

## Art

The offices, the people and the decorations were **generated with AI** (Google Gemini's image model), then cut and reduced to a palette by `scripts/prepare-art.py` and `scripts/prepare-deco.py`. See [NOTICE](NOTICE).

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
