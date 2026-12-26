# Contributing

Thank you for helping. Bug reports, fixes, typings and documentation are all welcome.

For anything larger than a small fix, open an issue first, so we can agree on the approach before you spend time on it.

## Report a bug

Use the bug report form. The most useful report has a short piece of watch code that shows the problem, and says where you saw it: in the preview, in the Pebble emulator or on a watch. A difference between the preview and the watch is a bug, unless [docs/preview.md](docs/preview.md#what-differs-from-the-watch) lists it.

Security problems go through [SECURITY.md](SECURITY.md), not a public issue.

## Set up

You need Node 20.19 or later, or 22.12 or later, and [pnpm](https://pnpm.io/installation).

```bash
pnpm install
pnpm dev          # builds the packages and opens the template in the preview
```

After a change in `packages/`, run `pnpm build:packages` again and restart the dev server.

## Check your change

```bash
pnpm build:packages
pnpm typecheck
pnpm test
pnpm build
```

GitHub runs these on every pull request, and also builds the hosted preview. It does not run `pebble build`. If you change the template or the bundling, run `pnpm pbw` in `template/` yourself with the Pebble SDK 4.44, and say so in the pull request.

## Match the watch

The preview must do what the watch does with Pebble SDK 4.44, including the things that go wrong there. When you add or change behaviour:

- Take it from the [PebbleOS](https://github.com/coredevices/PebbleOS) or [Moddable](https://github.com/Moddable-OpenSource/moddable) sources, or from a test in the Pebble emulator or on a watch. Say in the pull request which one you used. SDK 4.44 uses Moddable 8.3.1, and newer Moddable code can behave differently.
- Describe behaviour in your own code. Do not copy code from those projects, because their licences differ from this one.
- Do not commit font files. Some Pebble fonts have no licence file, which is why the preview downloads them.
- Add a test in the package's `test/` folder.
- Update the typings in `packages/alloy-types`, [docs/preview.md](docs/preview.md) and the [skills](skills/README.md) when they no longer match.

## Send a pull request

1. Fork the repository and make a branch from `main`.
2. Keep to one subject per pull request.
3. Describe what changes for someone using the toolkit, and how you tested it. Add a screenshot when the preview looks different.

By contributing, you agree that your work is released under the [MIT licence](LICENSE).
