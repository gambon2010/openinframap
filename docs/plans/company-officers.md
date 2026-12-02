# The people behind companies (plan, 2026-12-03)

Asked (spec 10.127): add the public, open information about the people tied to a
company (presidents, managers, directors...), with an estimate of the space it takes.
Not started.

## What there is (looked up 2026-12-03)

The companies' data already imported (SIRENE, `extradata/sirene.py`) names no one but
sole traders (their business is in their own name: 14.0 million; 3.2 million more hid
theirs). Who runs a company is elsewhere:

| Source | What about people | Open? | Access | Size |
|---|---|---|---|---|
| **INPI's national business register (RNE)** | Each company's officers: a person's last name, first names, role (président, gérant, directeur général, administrateur, commissaire aux comptes...), since when, month and year of birth (never the day: the rules forbid it); or a company as officer of another (its SIREN) | Yes, free, Licence Ouverte | A personal account on data.inpi.fr, then technical access asked for in it ("Mes accès API / SFTP"); files on an SFTP server (JSON), updated daily | 7.5 to 11.6 million mandates on 5 million companies (two reusers' counts disagree); file size shown only after login |
| BODACC (DILA's legal announcements) | Creations, sales, changes (a new manager is in the announcement's free text), insolvency proceedings | Yes, free, no account | HTTPS and FTPS bulk files, an API | Large: about 2 million announcements a year since 2008 |
| National register of elected officials (RNE "élus", data.gouv.fr) | Mayors and councillors of each commune, département, region | Yes, free, no account | CSV on data.gouv.fr | About 550,000 people, tens of MB |
| Beneficial owners (bénéficiaires effectifs) | Who owns a company | **No:** closed to the public since the EU court's ruling of November 2022 | Professionals with a legal reason only | — |

INPI's own pages (data.inpi.fr) refuse automated reading; what's above comes from
INPI's technical documentation on inpi.fr (formalities JSON, v4.0, June 2025), the
Annuaire des entreprises' open source code (it imports the RNE's stock and daily
files the same way) and two reusers.

## Proposed

### 1. Access and measure (the owner first, then an hour)

The owner makes the data.inpi.fr account and asks for SFTP access (a personal
account: it can't be made for them), and saves its login in
`data/local/inpi-login.txt` (gitignored, like the debug login). Then: list the stock,
measure it, read a sample of the JSON against INPI's documentation, and fix the
estimate below.

### 2. The officers (a day)

- `scripts/extradata/inpi_rne.py`, a source like the others (`import fr-inpi-rne`):
  the stock once, then the daily files; read with a streaming JSON parser (the stock
  is too big to load whole: `ijson`, maintained), only the officers kept.
- `extra.company_officer`: the company's SIREN; a person (last name, first names,
  month and year of birth) or a company (its SIREN, its name); the role (INPI's code,
  its label from INPI's list); since when. Ended mandates left out (the stock has the
  current ones).
- The SFTP download through a maintained package (`paramiko`), behind the project's
  one download helper (`netsafe`).

### 3. In the app (a day)

- A company's card (`modules/details/company.ts`): its officers, each a line ("Paul
  BOEHLER, gérant, since 2012"); a company as officer, its name, clickable to its own.
- The search (`search/officers.py`): a person's name finds the companies they run,
  nearest first ("jean martin molsheim": Jean MARTIN, gérant of …, Molsheim), ranked
  after the companies; homonyms told apart by the company and town, and the month and
  year of birth on the card.

### 4. Optional, each on its own (half a day each)

- **Mayors and councillors** (the register of elected officials): "maire de Molsheim"
  finds the town hall, the mayor on its card. Small, no account.
- **BODACC's insolvency proceedings only** (receivership, liquidation: about 60,000 a
  year): "in receivership since 2025" on the company's card. Not all announcements:
  about 2 million a year, mostly free text, and the officers they name are already in
  the RNE, structured.

## Size (estimates, to be measured in step 1)

| What | Download kept | In the database | In an export |
|---|---|---|---|
| RNE officers (7.5 to 11.6 million mandates) | 5 to 10 GB (compressed JSON stock; a guess: INPI gives no size before login) | 1 to 1.4 GB of rows, 0.6 to 0.8 GB of indexes (names, SIREN): **1.6 to 2.2 GB** | 0.3 to 0.5 GB |
| Elected officials (optional) | under 100 MB | about 100 MB | a few MB |
| BODACC insolvencies (optional) | a few hundred MB | about 200 MB | about 50 MB |

The download can be dropped after the import (made again from INPI's server when
refreshed), keeping only the database's 2 GB.

## To decide

- The month and year of birth: kept (they tell two Jean Martin apart on the card) or
  left out (not needed to find a company)?
- The two optional parts.
- Personal data: these names are public by law (the register's purpose), published
  by INPI as open data; the app is for personal use and isn't published, so nothing
  more is needed. Residential addresses aren't in the open files.
