# Plan: the fork's interface in React

Status: 🚧 in progress (branch `react-ui`, started 2026-12-24). How it's organised once
done: "React" in [FORK_ARCHITECTURE.md](../FORK_ARCHITECTURE.md).

**Goal:** every piece of interface in `web/src/fork/` a React component, nothing left in
redom; upstream's files stay as they are. Whoever uses the map sees no difference.

**Rules**
- The page's structure and CSS classes are kept: the walk (below) can compare them.
- No half-way state left behind: no redom kept "for now", no two ways to make a panel.
- The map's drawing and the data's logic aren't interface: they stay plain TypeScript.
- Tests go through what a person does (Testing Library: click, type, read), not
  through a component's insides.

| # | Step | Status |
|---|---|---|
| 1 | Tooling: React, Testing Library, React's lint rules, `.tsx` in every check | ✅ |
| 2 | Shared pieces (`ui/`): panels, windows, menus, chips, details, the dock, settings | ✅ |
| 3 | The modules other than My layers | ✅ |
| 4 | My layers | ✅ |
| 5 | `structure.test.ts` refuses what isn't React | ✅ |
| 6 | The walk through the real app, before and after, compared; what it leaves out (copying, the PDF, the keyboard, a conflict between two people, unsaved work after a reload) tried on its own | ✅ |
| 7 | Merge into `data-sources` once the owner has tried it | 📋 |
