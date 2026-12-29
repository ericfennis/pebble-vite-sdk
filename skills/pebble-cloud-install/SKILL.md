---
name: pebble-cloud-install
description: Put a Pebble app from this repository on someone's own watch through Pebble's cloud, by asking them to turn on Dev Connection and sending them a sign-in link. Use when someone wants to see or try an app on their real watch, above all when you run in a cloud container or on another network than their phone.
---

# Install on someone's watch through the cloud

`pebble install --cloudpebble` reaches the watch through Pebble's servers and the person's phone. You and the phone can be on different networks.

This changes someone's watch, so do it only when they ask. They do two things on their phone: turn on Dev Connection and sign in. Everything else is yours.

Checked with SDK 4.44 and pebble tool 5.5.1.

## 1. Build first

The sign-in link lasts 5 minutes, so have the app ready before you ask for anything.

```bash
uv tool install pebble-tool && pebble sdk install latest    # once
pnpm --filter <name> typecheck
pnpm --filter <name> pbw                                    # makes apps/<name>/build/<name>.pbw
```

Look at the app in the preview (`pebble-preview`) or the emulator (`pebble-emulator`) too, so that you don't send a broken app to a watch.

## 2. Ask whether they are ready

Ask them to:

1. Keep the watch connected to the phone.
2. Turn on **Dev Connection** in the Pebble app: Devices, then the three dots next to the watch.
3. Tell you when they can open a sign-in link right away.

Wait for the answer. Skip step 3 if `pebble login --status` already says "logged in".

## 3. Send the sign-in link

Start the login in the background and read the link from its output:

```bash
PYTHONUNBUFFERED=1 nohup pebble login --no-open-browser > /tmp/pebble-login.log 2>&1 &
sleep 5
cat /tmp/pebble-login.log
```

Send the whole link, and only to the person whose watch it is: whoever signs in with it connects their Pebble account to this machine. Say with it:

- The link works for 5 minutes.
- After signing in, the phone may show a page on `localhost` that does not load. That is expected, and they can close it.
- They tell you when they have signed in. They should never send you a password or a code.

The command must keep running while you wait. If your environment stops background processes between messages, see "When it fails".

## 4. Finish the login

The page on `localhost` was meant for the waiting command, but it opened on the phone. Once they say they have signed in, open it here instead:

```bash
curl -s --noproxy localhost http://localhost:60000/
sleep 5
cat /tmp/pebble-login.log
pebble login --status
```

Do not run this `curl` before they have signed in. The command then stops with `Timed out waiting for OAuth broker exchange`, and you need a new link.

## 5. Install

From `apps/<name>`:

```bash
timeout 90 pebble install --cloudpebble
```

`Waiting for phone to connect...` means that it does not see the phone. Ask them to check Dev Connection. A command that was already waiting may not notice the phone, so stop it and start it again after they turn the connection on.

`App install succeeded` says that the file arrived. Ask what they see on the watch before you report that it works.

For a new version, build and run this step again. The login stays.

## 6. Clean up

When they are done, sign out and remind them to turn off Dev Connection:

```bash
pebble logout
rm /tmp/pebble-login.log
```

On their own computer, ask before you sign them out.

## When it fails

| You see | What to do |
| --- | --- |
| `You must be logged in` | do steps 3 and 4 |
| `Timed out waiting for OAuth broker exchange` | they had not finished signing in; start step 3 again with a new link |
| The link has expired | start step 3 again |
| `Address already in use` | an earlier `pebble login` still runs; stop it and start step 3 again |
| `curl` cannot connect to `localhost:60000` | the login command stopped while you waited; start step 3 again, and keep it running in a way that your environment allows |
| It cannot reach a server | the network of the machine has to allow `appstore-api.repebble.com`, `cloudpebble-proxy.repebble.com`, `identitytoolkit.googleapis.com` and `securetoken.googleapis.com`; installing the SDK also needs `sdk.core.store` |
| The watch shows an error or a white screen | use the `pebble-emulator` skill and read the log |
