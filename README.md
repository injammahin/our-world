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
