import { expect, test } from 'vitest'
import { readHours } from '../core/opening-hours.ts'
import { dayWords, nextWords, stateWord } from './hours-words.ts'

async function at(value: string, time: string) {
  const hours = (await readHours(value, '75'))!.at(new Date(`${time}:00+01:00`))
  return { said: [stateWord(hours), nextWords(hours)], today: dayWords(hours.days[0].spans) }
}

test('open: until when', async () => {
  const value = 'Mo-Fr 08:00-12:00,14:00-18:00'
  expect(await at(value, '2027-01-04T10:00')).toEqual({
    said: ['Open', 'closes at 12:00'],
    today: '08:00–12:00, 14:00–18:00'
  })
  expect((await at(value, '2027-01-04T11:35')).said).toEqual(['Closing soon', 'closes at 12:00'])
  // Past midnight is still tonight.
  expect((await at('Fr 18:00-02:00', '2027-01-08T22:00')).said).toEqual(['Open', 'closes at 02:00'])
})

test('closed: opens today, tomorrow, another day, in the season', async () => {
  const value = 'Mo-Fr 08:30-12:00,14:00-18:00'
  expect((await at(value, '2027-01-04T13:00')).said).toEqual(['Closed', 'opens at 14:00'])
  expect((await at(value, '2027-01-04T19:00')).said).toEqual(['Closed', 'opens tomorrow at 08:30'])
  const friday = await at(value, '2027-01-08T19:00')
  expect(friday.said).toEqual(['Closed', 'opens Monday at 08:30'])
  expect((await at('Jul-Aug 10:00-18:00', '2027-01-04T10:00')).said[1]).toMatch(
    /^opens .*(July|Jul).* at 10:00$/
  )
  expect((await at('closed', '2027-01-04T10:00')).said).toEqual(['Closed', undefined])
})

test('day and night, and only a start given', async () => {
  expect(await at('24/7', '2027-01-04T10:00')).toEqual({
    said: ['Open', 'day and night'],
    today: 'Day and night'
  })
  expect(await at('Mo-Su 18:00+', '2027-01-04T19:00')).toEqual({
    said: [undefined, undefined],
    today: 'from 18:00'
  })
})
