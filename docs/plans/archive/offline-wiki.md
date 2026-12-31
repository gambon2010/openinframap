# Wiki pages opened from this computer (specs 10.1, 10.152; plan, 2026-12-31, done the same day)

Asked: a wiki link on the map (a power plant's, for instance) opens the page in the local
wiki instead of online; look into taking the pictures from there too. Shared with the local AI
project (`/mnt/ssd1/Work/ai-optim/docs/plans/offline-library.md`), which reads the same files.

## What was measured (2026-12-31, on the real file, read only)

`/mnt/HDD1/Kiwix` already holds 31 files, among them the whole English Wikipedia with
pictures (110 GB, January 2024).

| The 13,733 map items linked to Wikidata | |
|---|---|
| with an English article | 2,244, of which **2,139 (95 %) are in the file** |
| with a French or English one | 3,077 |
| with a French, English or German one | 5,627 (German alone: 3,900) |
| with no Wikipedia article at all | 4,252 |
| with a picture downloaded already | 9,502 (374 MB) |
| with a page on GEM's wiki | 724 (321 of them without a French or English article) |

The 105 missing are articles written or renamed since January 2024. Opening a page takes 0.09 s
(half of them; 2.6 s at worst, the disk being a hard drive).

## Pictures: ours stay

- Only 2,268 of our 9,502 pictures are of items with a French or English article: replacing
  them would lose three out of four.
- Ours are larger (330 pixels wide against 250, the median).
- **But the wiki fills gaps:** 809 items have such an article and no picture here. The article's first
  photo is shown then (a photo only, never a logo or a map; 85 % of articles have one).
- The article itself, one click away, has all its pictures.

## How it works

**Links open on the Kiwix server** (asked 2026-12-31), `http://127.0.0.1:8094`, which the AI
project runs: the article as Kiwix shows it, with its search and its pictures. Its address is a
setting (Settings → Map sources); empty, links go online as before.

**Which pages there are is looked up once**, by `scripts/wiki_pages.py` with `libzim` (Kiwix's own
library), and kept in `data/map/wiki/`: the backend gives it with a feature's details, before the
link is shown, so a link is never dead. (First planned: the backend reading the 110 GB file itself. The
list is instant, Docker needs no access to the folder, and it goes on the external drive.)

1. A card's Wikipedia link leads to the article on the server: the interface's language, English,
   then any other there is a file for. (Features with an article in neither of the first two have no
   Wikipedia link, as before.)
2. **An article that isn't in the files:** the link goes online, as today, and is marked as such.
3. **The server isn't running, or the map is used from another computer** (the server only answers
   on this one): the link goes online too. The browser asks the server for its list of files at the start, and again when a page's file isn't in it.
4. A newer or another language's file put in the folder is noticed at the next `start.sh`.

What the two projects share is the folder and the server. The map writes nothing in the folder
but GEM's file.

**GEM's wiki** (Global Energy Monitor: power plants, mines, pipelines) has no Kiwix file: ours is
made by `scripts/gem_wiki.py`, pictures included, which says which pictures it couldn't have. It
goes in the same folder, and in the server's list of files, so the AI has it too.

## Steps

1. **The list** (`scripts/wiki_pages.py`): the files found, each item's pages. **Done 2026-12-31.**
2. **The links:** Wikipedia's and GEM's on the cards. A green dot tells a local page from an online
   one. **Done 2026-12-31.** (A `wikipedia` tag alone isn't in the map's tiles: those have no link.)
3. **Pictures** for the items without one. **Done 2026-12-31.**
4. **GEM's pages:** the script, the file (743 pages, their 8 pictures, 2.9 MB), the link. **Done 2026-12-31.**
5. **The external drive:** the wiki offered as an option, with its size, and a Kiwix server to show it;
   without it, links go online. **Done 2026-12-31**, tested in the scripts' sandbox and the server on the
   real file; not copied to a real drive.
6. Docs, the whole check on ten items in the real app with the network cut in the browser. **Done
   2026-12-31 for Wikipedia** (nine power plants open there, and online without the server; the tenth
   click was on a solar panel, which has no article), and for GEM on two plants, with a test server
   given its file: the user's own shows it once restarted.

## Decided (2026-12-31)

- No German Wikipedia for now, maybe later: those links go online, as today.
- GEM's pages kept, with their pictures, in a file Kiwix can serve.
- Wiki pages open on the Kiwix server, not in a page of the map's own.
