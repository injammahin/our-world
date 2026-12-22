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
