# Agent skills

Instructions that teach a coding agent to make Pebble apps with this toolkit. They follow the [Agent Skills](https://agentskills.io) format, so Claude Code, Codex, Cursor and others can read them.

| Skill | What the agent does with it |
| --- | --- |
| [pebble-app](pebble-app/SKILL.md) | Creates a watchface or app and writes its code. Has working examples and notes on fonts, drawing and the phone. |
| [pebble-preview](pebble-preview/SKILL.md) | Runs an app in the browser preview, operates it and takes screenshots. |
| [pebble-emulator](pebble-emulator/SKILL.md) | Builds the `.pbw`, runs it in the Pebble emulator, reads logs and takes screenshots. |
| [pebble-cloud-install](pebble-cloud-install/SKILL.md) | Puts an app on your own watch from any machine: asks you to turn on Dev Connection, sends you a sign-in link and installs. |

Open this repository in your agent and ask for what you want, such as "make a watchface with the phases of the moon". `.claude/skills` and `.agents/skills` link to the folders here, so there is nothing to install. On Windows, Git needs `core.symlinks` set to `true` before you clone.

The skills only work inside this repository, because their commands and paths expect its folders.

The idea and the three-part loop of writing, running and looking come from Core Devices' [pebble-watchface-agent-skill](https://github.com/coredevices/pebble-watchface-agent-skill), which covers apps in C and plain JavaScript.
