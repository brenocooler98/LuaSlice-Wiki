# LuaSlice Wiki

Docs for the LuaSlice FNF engine, installable as a Progressive Web App that works offline.

- `node build.mjs` rebuilds `content.js` from the LuaSlice source
- `node serve.mjs` serves the wiki at http://localhost:4173
- `sw.js` caches the wiki for offline use; bump `VERSION` in it when you want installed copies to refresh their cache
- `icons/` holds the app icons and the optimized `logo.webp`, generated from `logo.png`
- `generator.js` is the Script generator page (`#generator`); it loads only when that page is opened
- `playground.js` and `lua-runtime.js` are the Lua playground (`#playground`): Lua 5.3 via fengari with a mock of the LuaSlice and Psych APIs
- The API index (`#api-index`), the command palette (Ctrl+K) and the tooltips on API names are built from the Helper API, Raw bridge API, Hooks and Psych callbacks pages, so they update when `content.js` is rebuilt
- `vendor/` has local copies of marked and a highlight.js build with Lua, Haxe, JavaScript, JSON and Bash, and fengari-web for the playground

This uses AI
