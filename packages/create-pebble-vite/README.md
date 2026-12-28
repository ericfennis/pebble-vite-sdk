# create-pebble-vite

Sets up a new watchface or app for the Pebble Time 2 and Pebble Round 2, in TypeScript with a browser preview.

```bash
pnpm create pebble-vite
```

It asks for a name, and whether you want a watchface or an app. To skip the questions:

```bash
pnpm create pebble-vite my-face --watchface
pnpm create pebble-vite my-app --app
```

It works with npm too: `npm create pebble-vite`. With npm, put `--` before the options.

Then open `src/watch/main.ts` and start programming. [Get started](https://github.com/ericfennis/pebble-vite-sdk#get-started) walks you through it.
