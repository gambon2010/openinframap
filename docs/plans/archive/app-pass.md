# A pass over the whole app (spec 10.153; done 2026-12-31)

Asked (2026-12-31): go over the whole app for bugs, architecture issues and improvements; a plan for
anything big, then start it.

## Found and corrected

| Where | What was wrong |
|---|---|
| Gate | **Six tabs froze the app**: over HTTP/1.1 a browser opens six connections to a site, and each tab keeps one for the live updates. HTTP/2 now (one connection for all). |
| Live updates | After a restart of the backend a page heard nothing more until reloaded: a browser gives up for good on an answer other than 200. It's asked again, less and less often. |
| My layers | Changes not sent yet (a draft, offline) were kept for the browser, not the account: whoever logged in next saw them and sent them as theirs. |
| My layers | A setting (a layer hidden, a folder) changed just before closing the page was lost. |
| My layers | A change the database can't take answered "server error", so the page tried it again for ever: it's refused now, and set aside. |
| Accounts | The login's cookie ended 30 days after logging in, though the session was renewed. |
| Accounts | A cookie of another app on the same computer could hide the login's. |
| Accounts | "Ann" and "ann" could both exist, though logging in doesn't tell them apart. |
| Accounts | An admin's request could give an AI program's account a password. |
| Search | Equal names ("Poste", "Hôpital") came in any order, from anywhere in France: the nearest first. |
| Cards, search | Answers were kept a day by the browser: old ones after a rebuild. Five minutes now. |
| Containers | After a restart of the computer only the gate came back, answering "bad gateway". |
| Build | Two builds of the same data numbered lines, and so towers, differently. |
| Builds | A rebuild kept My layers only when something had been saved in it: accounts alone were lost. A database that didn't answer counted as an empty one, and could be wiped without a copy. |
| Builds | The country boundaries needed the internet at each build: converted once now, and kept. |
| Builds | The railways and taxiways were never cut out again after an OpenStreetMap update; a cut stopped half-way was taken for a finished one. |
| Extra data | On a new computer, without INPI's folder, the list of extra data stopped with an error. |
| Extra data | IGN's map sheets: a failed download left an empty file, taken for the real one from then on. |
| Offline maps | A new download forgot those waiting for Resume. |
| Pictures | A thing whose image is "no value" on Wikidata stopped the pictures' download. |
| Search | Three places were missing: another object, elsewhere, has the same OpenStreetMap number (one a point, the other an outline). Back at the next rebuild. |
| My layers, map | What's added to the map's style waited for every tile to be loaded: a drawn line, the colours or the imagery came late, or not at all. |
| My layers | A drag let go over a panel never ended; a double-click copied a thing twice; Ctrl+C on a card's words copied the symbol. |
| My layers | A copied building lost its number, height and floors in a KML file and back. |
| Windows | With a window open, Delete or a tool's letter acted on the map behind it. |
| Cards | The slower of two clicks replaced the newer card; a website written without "https://" opened on the map's own address. |
| Companies and people | The backend out of reach showed "no result". |
| Satellite dates | A square that failed once stayed empty; "since the last one" on the day itself asked for a period ending before it began; the search said it was over with days still being looked at. |
| Line of sight | "No terrain here" was also said when the server didn't answer. |
| Backend | On a busy disk (an export, a large copy), **the whole app froze**, up to 16 s at a time measured: the map files were read in a way that stops all of Python while the disk answers, and each imagery tile listed its folder on the server's only thread. 13 ms now under the same load. |
| Accounts | Recent searches were shown to whoever logged in next in the same browser. |
| Everywhere | What loads once (symbols, graphics, fonts, whose account it is) stayed broken until the page was reloaded when its first loading failed. |

## Read

All of the fork: the backend and its build steps, the browser's modules, services and `ui`, the scripts,
the SQL, the gate and the containers. No change of architecture was needed: the layers hold (tests check
them), and what was written several times is now in one place (`core/map-style.ts`, `core/load-once.ts`,
`ui/copy-button.tsx`).

## Known, left as they are

- Two tabs of one account, both with a draft: the last one to change keeps its unsent changes for the next
  visit, the other's are lost if closed before sending.
- A setting changed in the half second before the server's settings arrive, when the page opens, is lost.
- The search finds things by their names: "dialyse strasbourg" (a kind and a town) finds nothing.
- Making the depots' table again by hand drops the search's: `export-db.sh` refuses to export without it.
