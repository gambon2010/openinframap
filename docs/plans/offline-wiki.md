# Wiki pages opened from this computer (specs 10.1, 10.152; plan, 2026-12-31)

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

**The map's backend reads the wiki files itself**, with `libzim`, the library made by Kiwix's
own authors. The AI project's kiwix-serve isn't needed for it. Why not link to kiwix-serve:

- it only listens on this computer: links would be dead from another computer using the map;
- it would have to be running; the map would depend on the other project;
- a missing page has to be known before the link is shown, not after the click.

What the two projects share is the folder. Nothing is copied, nothing written in it.

1. `/wiki/<language>/<title>` shows the article from the file, behind the map's login. The
   languages in turn: the interface's, English, then any other there is a file for.
2. **An article that isn't in the files:** the link goes online, as today, and is marked as such.
   Never a dead link.
3. A line at the top of the page: which copy it is ("January 2024"), and the online page.
4. Links between articles work. An article's coordinates open the map there.
5. The pages can't run scripts or reach the map's session (they come from a file we didn't make).
6. A newer or another language's file put in the folder is found by itself at the next start:
   its language, date and page addresses (older files have an `A/` prefix) are read from the file.

**GEM's wiki** isn't available as a Kiwix file. Its 724 pages are fetched once, slowly (article pages
only, which its rules allow; about an hour), and packed into a file of the same kind: the same code
reads it, and the AI can too.

## Steps

1. **The reader** (`web-backend/src/fork/wiki/`): the files found, an article, its pictures and styles,
   redirects, the safety rules. Tests on a tiny file made by the test.
2. **The links:** the cards' Wikipedia link (one line in upstream's `external-links.ts`), and items that
   only have a `wikipedia` tag. A mark tells a local page from an online one.
3. **Pictures** for the items without one.
4. **GEM's pages:** the script, the file, the link.
5. **The external drive:** the wiki offered as an option, with its size; without it, links go online.
6. Docs, the whole check on ten items in the real app with the network cut in the browser.

## To decide

1. **German Wikipedia?** It would add local pages for up to 2,550 more items, more than any other
   language. Its size is still to be looked up. French is already proposed by the AI project (55 GB with
   pictures) and serves both. 208 GB are free on the disk.
2. **GEM's file in `/mnt/HDD1/Kiwix`**, beside the others, so the AI finds it too? Recommended; the
   other project was told the folder is only read, so it needs a yes.
