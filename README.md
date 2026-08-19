# RICOCHET — The Gilded Vault

A single-level, souls-flavored 2D pixel-art metroidvania platformer. No build
step, no dependencies — open `index.html` in a browser and play.

## The one mechanic

You carry **six bullets** and will never be given more.

- Shots **ricochet** off stone, crystal, and gilded shields, losing energy on
  stone but never on crystal.
- After a bounce, a bullet can be **caught mid-air** on its reflected path —
  or gathered off the ground where it finally falls.
- Everything is built around that loop: shield-bearing Sentinels who must be
  hit from behind (or by a banked shot), switches tucked behind corners and
  ceiling slits that only a ricochet or a threaded shot can reach, and a
  final boss whose shield turns your own bullets back at you.

## Movement

Celeste/Hollow Knight-style: fast run, variable-height jump with coyote time
and input buffering, wall slide + wall jump, and an 8-way **dash-roll with
invulnerability frames** (your souls-roll).

## Structure

One long level: awakening hall → sunken corridor → the shaft → sentinel
gauntlet → crystal cavern → processional → the arena. Lanterns are bonfires:
resting restores health and bullets, sets your checkpoint — and wakes every
enemy in the vault again. Death returns you to your last lantern.

At the end: **The Gilded Warden**, a three-phase boss with leaping slams,
projectile fans, a bullet-reflecting shield stance with a counter-lunge,
arena-wide dashes, falling shards, summons, and a teleporting nova whose
exposed core takes double damage — with crystal pillars appearing in phase 2
so banked shots stay on the table.

## Controls

| Input | Action |
| --- | --- |
| A / D or ◀ ▶ | Move |
| Space | Jump (hold for height, down+jump to drop through platforms) |
| Shift / C | Dash-roll (i-frames) |
| Mouse | Aim |
| Left click / X | Fire |
| Esc / P | Pause |
| M | Mute |

## Run it

```
open index.html          # or just double-click it
# or serve it:
python3 -m http.server   # then http://localhost:8000
```
