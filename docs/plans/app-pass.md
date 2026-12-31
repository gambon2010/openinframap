# A pass over the whole app (spec 10.153; started 2026-12-31)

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

## Read so far

Backend: accounts, My layers, the exchange between computers, search, directory, cards, satellite dates,
tiles, terrain's elevations. Browser: My layers' state. The gate and the containers.

## Left to read

Backend: radio, sight, indoor, background, `ai/`. Browser: the other modules, services, `ui`. Scripts. SQL.
