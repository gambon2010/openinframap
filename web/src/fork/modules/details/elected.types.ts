// Fork: what web-backend elected.py answers for the cards (council.tsx, elected.ts).

/** A list as a card shows it: its name, political label (and its code), share of the
 * votes cast, the round it won seats in. */
export interface ElectedList {
  name: string
  label: string | null
  label_code: string | null
  votes_pct: number | null
  round: number | null
}

/** A list that won seats on a commune's council: how many its councillors hold now. */
export interface CouncilList extends ElectedList {
  seats: number
}

/** A council's member: their number, as text (their card), offices ("Maire", "1er adjoint au
 * Maire"; none for a councillor), their list's name, the year they were born. */
export interface CouncilMember {
  person: string
  name: string
  offices: string[]
  list_name: string | null
  born: string | null
}

/** /elected/council: the commune at a point, its lists and members (mayor first). */
export interface Council {
  commune: { code: string; name: string }
  lists: CouncilList[]
  members: CouncilMember[]
}

/** A mandate on a person's card: the register's file (kind), its office, what it's
 * for (area: the commune, the community of communes, the canton...), the commune's
 * name when it has one, since when, the list it was won on. */
export interface ElectedMandate {
  kind: string
  office: string | null
  area: string | null
  area_code: string | null
  town: string | null
  since: string | null
  list: ElectedList | null
}

/** /elected/person/{person}: a person's card. */
export interface ElectedPerson {
  name: string
  born: string | null
  profession: string | null
  mandates: ElectedMandate[]
}
