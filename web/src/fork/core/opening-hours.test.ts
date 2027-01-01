import { expect, test } from 'vitest'
import { type HoursNow, isWholeDay, readHours, wallClock } from './opening-hours.ts'

/** The hours at a French time ("2027-01-04T10:00", winter time). */
async function at(value: string, time: string, department: string | null = '75'): Promise<HoursNow> {
  const hours = await readHours(value, department)
  if (!hours) throw new Error(`not read: ${value}`)
  return hours.at(new Date(`${time}:00+01:00`))
}

const clock = (date: Date | null) =>
  date && `${date.getDate()}/${date.getMonth() + 1} ${date.getHours()}:${date.getMinutes()}`

test('open until the break, closed until the afternoon', async () => {
  const value = 'Mo-Fr 08:00-12:00,14:00-18:00'
  const morning = await at(value, '2027-01-04T10:00')
  expect([morning.state, clock(morning.changesAt)]).toEqual(['open', '4/1 12:0'])
  const noon = await at(value, '2027-01-04T12:30')
  expect([noon.state, clock(noon.changesAt)]).toEqual(['closed', '4/1 14:0'])
  // Seven days from today: Monday to Sunday.
  expect(morning.days.map((day) => day.spans.length)).toEqual([2, 2, 2, 2, 2, 0, 0])
})

test('a night out belongs to the evening it began', async () => {
  const night = await at('Fr,Sa 18:00-02:00', '2027-01-09T01:00')
  expect([night.state, clock(night.changesAt)]).toEqual(['open', '9/1 2:0'])
  // It's Saturday: its own evening only, not the end of Friday's.
  expect(night.days[0].spans.map((span) => clock(span.from))).toEqual(['9/1 18:0'])
})

test('day and night: each day whole, no change to come', async () => {
  const always = await at('24/7', '2027-01-04T10:00')
  expect([always.state, always.changesAt]).toEqual(['open', null])
  expect(always.days.every((day) => day.spans.length === 1 && isWholeDay(day.spans[0]))).toBe(true)
})

test('only a start given: not sure to be open after it', async () => {
  const evening = await at('Mo-Su 18:00+', '2027-01-04T19:00')
  expect([evening.state, evening.comment]).toEqual(['unknown', undefined])
  expect(evening.days[0].spans[0]).toMatchObject({ sure: false, comment: undefined })
})

test('on appointment: said as written, neither open nor closed', async () => {
  const visit = await at('"sur rendez-vous"', '2027-01-04T10:00')
  expect([visit.state, visit.comment]).toEqual(['unknown', 'sur rendez-vous'])
})

test('public holidays: counted when the hours say them, a doubt otherwise', async () => {
  const newYear = '2027-01-01T10:00'
  expect((await at('Mo-Su 08:00-18:00', newYear)).mayDiffer).toBe(true)
  const said = await at('Mo-Su 08:00-18:00; PH off', newYear)
  expect([said.state, said.mayDiffer]).toEqual(['closed', false])
  expect((await at('Mo-Su 08:00-18:00', '2027-01-04T10:00')).mayDiffer).toBe(false)
  expect((await at('24/7', newYear)).mayDiffer).toBe(false)
})

test('Good Friday is a holiday in Strasbourg, not in Paris', async () => {
  const goodFriday = '2027-03-26T10:00'
  const value = 'Mo-Su 08:00-18:00; PH off'
  expect((await at(value, goodFriday, '67')).state).toBe('closed')
  expect((await at(value, goodFriday, '75')).state).toBe('open')
  // School holidays go by region, which doesn't know that holiday: a doubt, not an answer.
  expect((await at(`${value}; SH 10:00-12:00`, goodFriday, '67')).mayDiffer).toBe(true)
})

test('school holidays', async () => {
  const value = 'We 14:00-18:00; SH Mo-Fr 10:00-18:00'
  expect((await at(value, '2027-02-17T11:00', '69')).state).toBe('open')
  expect((await at(value, '2027-01-06T11:00', '69')).state).toBe('closed')
})

test('what cannot be read is null, and so are holidays nowhere known', async () => {
  expect(await readHours('réservation obligatoire, ouvert de 9h à 21h en été', '75')).toBeNull()
  expect(await readHours('Mo-Fr 08:00-12:00; PH off', null)).toBeNull()
})

test('dates long past end the search for the next change', async () => {
  const past = await at('2019 Jul 01-2019 Aug 31 10:00-18:00', '2027-01-04T10:00')
  expect([past.state, past.changesAt]).toEqual(['closed', null])
})

test("the place's clock, not this computer's", () => {
  const noonInLondon = new Date('2027-07-01T12:00:00Z')
  expect(wallClock(noonInLondon, 'Europe/Paris').getHours()).toBe(14)
  expect(wallClock(noonInLondon, undefined)).toBe(noonInLondon)
})
