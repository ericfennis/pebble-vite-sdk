# The emulator on a machine without a screen

Checked in a cloud container with pebble tool 5.5.1.

1. Give the emulator no window and no sound, in every shell that starts it:
   ```bash
   export SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy
   ```
2. If every install ends in `Connection refused`, the machine probably has no IPv6 (`/proc/net/if_inet6` is missing). The simulated phone then cannot start. In a container of your own, let it listen on IPv4:
   ```bash
   pebble kill
   file=$(find "$(uv tool dir)/pebble-tool" -path '*pypkjs/runner/websocket.py')
   sed -i 's/WSGIServer(("", self.port)/WSGIServer(("127.0.0.1", self.port)/' "$file"
   ```
   This changes the installed tool. Do not do it on someone's own computer without asking.
3. The first install after that can still be refused once, while the emulator starts. Run it again.

The emulated watch's clock ran in UTC there.

The simulated phone refuses connections to local addresses. If the container reaches the internet through a proxy on `127.0.0.1`, web requests from the app fail there. Test those in the preview, with `NODE_USE_ENV_PROXY=1`, and on a real watch.
