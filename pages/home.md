# LuaSlice Wiki

<div class="home-top">
<div>

LuaSlice is a Friday Night Funkin' engine based on V-Slice. You can write mods for it in Lua or Haxe, and it also runs Psych Engine 1.0.4 Lua scripts.

</div>
<img class="home-logo" src="icons/logo.webp" alt="LuaSlice Engine logo">
</div>

## Where to start

- [Installing mods](#install): where the `mods` folder is on each platform.
- [Your first script](#first-script): a small Lua script for the Tutorial song.
- [Tutorials](#tutorials): adding a character, a stage, and a song with a week.
- [LuaSlice Lua API](#api-overview): script folders, hooks, helpers, the raw bridge, and examples.
- [Psych Lua API](#psych-guide): running Psych Engine scripts, and what differs on V-Slice.

## Script types

| Extension | Language | Loads |
| --- | --- | --- |
| `.lua` | LuaSlice Lua | Isolated: each file has its own environment |
| `.luag` | LuaSlice Lua | Global: shared environment, good for helper modules |
| `.luap` | Psych Lua | One Psych-style script, with the Psych Engine 1.0.4 API |
| `.luapg` | Psych Lua | Same, but discovered globally for every song |
| `.ss` / `.ssg` | SScript (Haxe-style) | Isolated / global |
| `.nx` / `.nxg` | NxScript | Isolated / global |
| `.hxc` | HScript | FNF's own module system |

`.lua` and `.luap` are separate runtimes and don't read each other's files. Moving a Psych Engine script over means renaming it to `.luap`. Writing something new for LuaSlice means `.lua`.

## FAQ

**Is this like Psych Engine or P-Slice's Lua API?**
Kind of. LuaSlice has its own Lua API, built from the game's Haxe code, and it also includes the Psych Engine 1.0.4 Lua API as a separate loader.

**Can I use Psych Engine or P-Slice scripts and mods?**
Scripts, yes, if they were made for Psych Engine 1.0.4. Rename them from `.lua` to `.luap`. Whole mods need more: songs, characters, stages and events still have to work with V-Slice. See [Differences from Psych](#psych-diff).

**Does LuaSlice still use Haxe?**
Yes. You can code in Haxe and Lua. HScript modules, SScript and NxScript are all supported.

**How do I check the API in the build I'm running?**
In-game, call `LuaSlice.api.list()` to list the API in your build, or `LuaSlice.api.find('functionName')` to look up one function.
