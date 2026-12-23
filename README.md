# 🌙 Nowrin's Dream Garden

A living 3D garden made for Nowrin by Mahin: her lilies, roses and sunflowers (cut from real photos and upscaled),
white bunnies, cockatiels, a gallery of our memories, and a day / night switch that brings out the moon,
the galaxies, the stars, shooting stars and fireflies that write her name.

## Run it
Double-click **start.bat**, or in this folder:

```
npm install
npm run dev
```

It opens **http://localhost:5199** in the browser.

## What's inside
- **Day / Night**: the switch at the top right. The sun sets, the moon rises, then the galaxies, stars and shooting stars appear, crickets start, and the fireflies write her name.
- **Photo gallery**: four framed photos stand along the path. Click one to walk up close; each photo has real depth (a 3D relief from an AI depth map), so moving the mouse looks around inside the memory.
- **The white bunny** hops over every couple of minutes, stops in front of her and chats as Mahin, with reply buttons.
- **Sounds** (all made in the browser): cockatiel whistles, the bunny's little babble, chimes, crickets and shooting-star sparkles. They start with the first click.
- Scroll or use the arrow keys to wander; click a flower to look closely.

## Make it yours ✏️
Everything personal is in **src/config.js**: names, the photo captions and where they stand, and everything the bunny says.
New photos also need new depth maps (`photoN_depth.png`, white = near) for the 3D effect. Without a matching map, set its `depth` in config.js to a plain grey image.

If a laptop struggles, add `?q=low` to the address. Quality is otherwise picked automatically, and resolution adapts to keep it smooth.


## Live garden (play together)

Everyone who opens the garden writes a name, picks one of 24 characters and walks in together,
with name tags, greetings (👋 button or keys 1–8), a mini-map (tap it to find a friend or jump to them).

- **On this computer:** double-click `start.bat` (it starts the live server and the garden),
  or run `npm run live` and `npm run dev` in two terminals. Open http://localhost:5199
- **Phones on the same Wi-Fi:** open `http://<this-computer's-IP>:5199` (vite prints the Network address).
- **Friends anywhere (internet):** host it: `npm run build` then `npm run serve`
  (one Node process serves the site and the live server on `PORT`, default 8080) on any Node host
  (Render, Railway, Fly.io, a VPS…), or share your local one through a tunnel such as cloudflared.

Controls: joystick / WASD to walk (Shift or push the joystick to the edge to run), drag to look,
pinch or scroll to move, two fingers or Q/E to float, the person icon switches first / third person.

### Practice friends (test on your own computer)

```bash
npm run build && npm run live   # the garden + live server on http://localhost:5200
npm run bots                    # in a second terminal: 4 friends join (npm run bots -- 3 for three)
```

They walk around near you, say hi, accept your invitations and really play: they fight back,
race, play tag and rock paper scissors, dance, hug and sit with you, and now and then they invite
you. They can't talk; to try voice, open the garden in a second browser or on your phone.

### Voice and games

- **Voice** is on when you enter; everyone within 100 m hears you, louder when closer and from
  the side you're on. Tap the mic to mute, ✕ to leave voice. Audio goes straight between players.
- **Play** (🎮, or tap someone's name): be partners, play-fight (punch & kick), dance, high five,
  hug, race, tag, rock paper scissors, sit together. Nothing starts until the other player says yes.
- **Animals** follow one shared clock, so everyone sees the same peacock, bunny or bird in the
  same place; a tap or a scare shows up for everyone.

## Together 💞

In 🎮 **Play** you can now also: 🤝 hold hands and walk together, 🌷 plant a flower together (it stays in the
garden with both names), 🌌 watch the sunset and the stars lying in the grass, 🙈 hide and seek, ✨ a glowing
flower hunt (first to 10), 🌸 a petal fight (no health, first to 10 hits) and 🦚 fly on a peacock together.
Every game keeps a small 🏆 score against each friend. Send a ✉️ **love letter**: it floats as a glowing envelope
only that person can see. The top row has 🎵 a shared song (everyone hears the same beat), 💃 dance to it,
🥕 a carrot the bunnies follow, and 🎙️ push-to-talk (hold the mic button, or V). Little birds land on the
shoulder of anyone who stands still. Weather follows the seasons: petals, light rain with a rainbow after,
autumn leaves, winter snow (try `?weather=rain` or `?season=autumn`).

### Voice between different networks

Phones on mobile data often can't connect voice directly. Add a TURN relay in Render → Environment:
`CF_TURN_KEY_ID` + `CF_TURN_KEY_TOKEN` (Cloudflare Realtime TURN, free tier), or `METERED_DOMAIN` +
`METERED_API_KEY` (metered.ca), or your own `TURN_URLS` / `TURN_USER` / `TURN_PASS`. The server hands them out at `/ice`.
Flowers and letters are saved in `server/data/` (or `DATA_DIR`), and every browser keeps a copy too.
