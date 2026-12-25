import { describe, expect, it } from 'vitest'

import {
  buildRouteDirectionTimetable,
  buildTimetableVariantInfos,
  parseTimetableKey,
  specialHasDataForDay,
  type TimetableRouteInfoSource,
  type TimetableVariantInfo,
} from './route-timetable'
import { scheduleForStop } from './lookup'
import type { HeadwayIndex, VariantSchedule } from './types'

const TST_EAST = {
  en: 'Tsim Sha Tsui East (Circular)',
  tc: '尖沙咀東(循環線)',
  sc: '尖沙咀东(循环线)',
}
const KAI_YIP = { en: 'Kai Yip Bus Terminus', tc: '啟業巴士總站', sc: '启业巴士总站' }
const KAI_TAK = { en: 'Kai Tak Bus Terminus', tc: '啟德巴士總站', sc: '启德巴士总站' }
const PING_TIN = { en: 'Ping Tin', tc: '平田', sc: '平田' }
const CENTRAL = { en: 'Central (Central Ferry Piers)', tc: '中環(渡輪碼頭)', sc: '中环(渡轮码头)' }
const ADMIRALTY = { en: 'Admiralty (Admiralty Centre)', tc: '金鐘(金鐘中心)', sc: '金钟(金钟中心)' }
const LOHAS_PARK = { en: 'Lohas Park Station', tc: '康城站', sc: '康城站' }
const TIU_KENG_LENG = { en: 'Tiu Keng Leng Station', tc: '調景嶺站', sc: '调景岭站' }
const TSUEN_WAN_WEST = { en: 'Tsuen Wan West Station', tc: '荃灣西站', sc: '荃湾西站' }

const OPTIONS_290X: TimetableVariantInfo[] = [
  { bound: 'O', serviceType: '1', origin: LOHAS_PARK, destination: TSUEN_WAN_WEST },
  { bound: 'O', serviceType: '2', origin: TIU_KENG_LENG, destination: TSUEN_WAN_WEST },
  { bound: 'O', serviceType: '3', origin: LOHAS_PARK, destination: TSUEN_WAN_WEST },
]

const OPTIONS_224X: TimetableVariantInfo[] = [
  { bound: 'O', serviceType: '1', origin: KAI_YIP, destination: TST_EAST },
  { bound: 'O', serviceType: '2', origin: KAI_YIP, destination: TST_EAST },
  { bound: 'O', serviceType: '3', origin: KAI_TAK, destination: TST_EAST },
]

const INDEX: HeadwayIndex = {
  updated: '2026-12-21',
  holidays: [],
  variants: {
    'kmb|224X|O|1': {
      src: ['1066'],
      span: {
        monday: ['0630', '2100'],
        saturday: ['0630', '2100'],
      },
      headway: {
        monday: [
          [390, 440, 25],
          [900, 1020, 30],
        ],
        saturday: [
          [390, 450, 30],
          [900, 1050, 30],
        ],
      },
    },
    'kmb|224X|O|2': {
      src: ['1000142'],
      span: {
        monday: ['0745', '1840'],
        saturday: ['0800', '1830'],
      },
      headway: {
        monday: [
          [390, 440, 25],
          [465, 505, 20],
        ],
        saturday: [
          [480, 510, 30],
          [1080, 1110, 30],
        ],
      },
    },
    'kmb|224X|O|3': {
      src: ['8482'],
      span: { monday: ['0805', '0805'] },
      departures: { monday: [485] },
    },
    'kmb|603|O|1': {
      src: ['1256'],
      span: { monday: ['0520', '2330'] },
      headway: {
        monday: [
          [320, 365, 15],
          [1140, 1410, 30],
        ],
      },
    },
    'kmb|603|O|2': {
      src: ['8317'],
      span: { monday: ['0742', '0754'] },
      departures: { monday: [462, 474] },
    },
    'kmb|290X|O|1': {
      src: ['8409'],
      span: { monday: ['0510', '2230'] },
      headway: { monday: [[470, 1040, 30]] },
    },
    'kmb|290X|O|2': {
      src: ['1000512'],
      span: { monday: ['0640', '0715'] },
      departures: { monday: [400, 435] },
    },
    'kmb|290X|O|3': {
      src: ['1000651'],
      span: { monday: ['1750', '1750'] },
      departures: { monday: [1070] },
    },
    'gmb|7|O|1': {
      src: ['2000'],
      span: { monday: ['0600', '2200'], saturday: ['0600', '2200'] },
      headway: { monday: [[360, 1320, 15]], saturday: [[360, 1320, 20]] },
      special: [
        {
          src: '9001',
          origin: 'OLD PIER',
          departures: { monday: [462, 474], saturday: [462] },
        },
        {
          src: '9002',
          origin: 'OLD PIER',
          departures: { monday: [480] },
        },
      ],
    },
    'ctb|9|O|1': {
      src: ['1000'],
      span: { monday: ['0600', '2200'] },
      headway: { monday: [[360, 1320, 20]] },
      special: [
        {
          src: 'S1',
          origin: 'MAIN TERMINUS',
          departures: { monday: [420] },
        },
      ],
    },
    'ctb|9|O|2': {
      src: ['S1'],
      span: { monday: ['0700', '0700'] },
      departures: { monday: [420] },
    },
    'ctb|77|O|1': {
      src: ['A'],
      span: { monday: ['0600', '2200'], sunday: ['0600', '2200'] },
      headway: { monday: [[360, 1320, 15]] },
    },
    'ctb|77|O|2': {
      src: ['B', 'C'],
      span: { monday: ['0700', '1900'], sunday: ['0700', '1900'] },
      headway: { monday: [[400, 1000, 20]] },
      freqSrc: [0],
      depBySrc: {
        '1': {
          origin: 'SIDE TERMINUS',
          departures: { sunday: [420, 450] },
        },
      },
    },
    'gmb|8|O|1': {
      src: ['A', 'B'],
      span: { monday: ['0600', '2200'] },
      headway: { monday: [[360, 1320, 15]] },
      freqSrc: [0],
      special: [
        { src: 'A', origin: 'SERVED ORIGIN', departures: { monday: [500] } },
        { src: 'B', origin: 'UNSERVED ORIGIN', departures: { monday: [600] } },
      ],
      stopCov: { STOP_A: [0], STOP_B: [1] },
    },
    'ctb|B5|I|1': {
      src: ['3000'],
      span: { monday: ['0600', '2300'] },
      headway: { monday: [[360, 1380, 20]] },
    },
    'ctb|B5|I|2': {
      src: ['3001'],
      span: { monday: ['0600', '2200'] },
      headway: { monday: [[360, 1320, 30]] },
      special: [
        {
          src: '3001',
          origin: 'SUNNY BAY STATION',
          departures: { monday: [390] },
        },
      ],
    },
  },
}

const OPTIONS_603: TimetableVariantInfo[] = [
  { bound: 'O', serviceType: '1', origin: PING_TIN, destination: CENTRAL },
  { bound: 'O', serviceType: '2', origin: PING_TIN, destination: ADMIRALTY },
]

function mainWindows(schedule: VariantSchedule | null, day: keyof VariantSchedule['span']) {
  return schedule?.headway?.[day] ?? []
}

describe('parseTimetableKey', () => {
  it('parses four-part and scoped five-part keys to the same family', () => {
    expect(parseTimetableKey('kmb|603|O|2')).toEqual({
      co: 'kmb',
      route: '603',
      bound: 'O',
      serviceType: '2',
      familyPrefix: 'kmb|603|O',
    })
    expect(parseTimetableKey('ctb|A26|I|2|1000462')?.familyPrefix).toBe('ctb|A26|I')
  })

  it('returns null for malformed keys', () => {
    expect(parseTimetableKey('kmb|603|O')).toBeNull()
    expect(parseTimetableKey('')).toBeNull()
  })
})

describe('buildRouteDirectionTimetable', () => {
  it('merges same-endpoint main variants into the main frequency schedule', () => {
    const direction = buildRouteDirectionTimetable(INDEX, 'kmb|224X|O|1', 'O', {
      variants: OPTIONS_224X,
    })!
    expect(direction.mainServiceType).toBe('1')
    expect(mainWindows(direction.main, 'monday')).toEqual([
      [390, 440, 25],
      [465, 505, 20],
      [900, 1020, 30],
    ])
    expect(mainWindows(direction.main, 'saturday')).toEqual([
      [390, 450, 30],
      [480, 510, 30],
      [900, 1050, 30],
      [1080, 1110, 30],
    ])
    // Service type 2 folded into main; only the different-origin Kai Tak
    // working stays as a special timetable.
    expect(direction.specials).toHaveLength(1)
    expect(direction.specials[0]).toMatchObject({
      kind: 'variant',
      serviceType: '3',
      info: { origin: KAI_TAK },
    })
  })

  it('keeps a same-origin variant with a different destination as special', () => {
    const direction = buildRouteDirectionTimetable(INDEX, 'kmb|603|O|1', 'O', {
      variants: OPTIONS_603,
    })!
    expect(mainWindows(direction.main, 'monday')).toEqual([
      [320, 365, 15],
      [1140, 1410, 30],
    ])
    expect(direction.specials).toHaveLength(1)
    expect(direction.specials[0]).toMatchObject({
      kind: 'variant',
      serviceType: '2',
      schedule: { departures: { monday: [462, 474] } },
      info: { destination: ADMIRALTY },
    })
  })

  it('keeps same-endpoint fixed-departure variants as special timetables', () => {
    const direction = buildRouteDirectionTimetable(INDEX, 'kmb|290X|O|1', 'O', {
      variants: OPTIONS_290X,
    })!
    expect(mainWindows(direction.main, 'monday')).toEqual([[470, 1040, 30]])
    expect(direction.specials.map((entry) => entry.serviceType)).toEqual(['2', '3'])
    expect(direction.specials[1]).toMatchObject({
      kind: 'variant',
      serviceType: '3',
      schedule: { departures: { monday: [1070] } },
      info: { origin: LOHAS_PARK, destination: TSUEN_WAN_WEST },
    })
    expect(specialHasDataForDay(direction.specials[1]!, 'monday')).toBe(true)
  })

  it('groups embedded extra departures by origin when no sibling variant carries them', () => {
    const direction = buildRouteDirectionTimetable(INDEX, 'gmb|7|O|1', 'O')!
    expect(direction.specials).toHaveLength(1)
    const extra = direction.specials[0]!
    expect(extra.kind).toBe('extra')
    expect(extra.kind === 'extra' ? extra.origin : '').toBe('OLD PIER')
    expect(extra.schedule.departures).toEqual({
      monday: [462, 474, 480],
      saturday: [462],
    })
    expect(extra.schedule.span).toEqual({
      monday: ['0742', '0800'],
      saturday: ['0742', '0742'],
    })
    expect(specialHasDataForDay(extra, 'monday')).toBe(true)
    expect(specialHasDataForDay(extra, 'sunday')).toBe(false)
  })

  it('does not repeat embedded extras already represented by a sibling variant', () => {
    const options: TimetableVariantInfo[] = [
      { bound: 'O', serviceType: '1', origin: KAI_YIP, destination: TST_EAST },
      { bound: 'O', serviceType: '2', origin: KAI_TAK, destination: TST_EAST },
    ]
    const direction = buildRouteDirectionTimetable(INDEX, 'ctb|9|O|1', 'O', {
      variants: options,
    })!
    expect(direction.specials).toHaveLength(1)
    expect(direction.specials[0]?.kind).toBe('variant')
    expect(direction.specials[0]?.serviceType).toBe('2')
  })

  it('keeps an embedded extra that belongs to a special variant itself', () => {
    const options: TimetableVariantInfo[] = [
      { bound: 'I', serviceType: '1', origin: CENTRAL, destination: KAI_TAK },
      { bound: 'I', serviceType: '2', origin: PING_TIN, destination: KAI_TAK },
    ]
    const direction = buildRouteDirectionTimetable(INDEX, 'ctb|B5|I|2', 'I', {
      variants: options,
    })!
    expect(direction.mainServiceType).toBe('1')
    expect(direction.specials.map((entry) => entry.kind)).toEqual(['variant', 'extra'])
    expect(direction.specials[1]).toMatchObject({
      kind: 'extra',
      origin: 'SUNNY BAY STATION',
      src: ['3001'],
    })
  })

  it('does not merge siblings for stop-level timetables', () => {
    const direction = buildRouteDirectionTimetable(INDEX, 'kmb|224X|O|1', 'O', {
      variants: OPTIONS_224X,
      stopId: 'SOME_STOP',
    })!
    expect(mainWindows(direction.main, 'monday')).toEqual([
      [390, 440, 25],
      [900, 1020, 30],
    ])
    expect(direction.specials.map((entry) => entry.serviceType)).toEqual(['2', '3'])
  })

  it('preserves split depBySrc groups and origins when merging same-endpoint mains', () => {
    const sideA = { en: 'Side A', tc: 'Side A', sc: 'Side A' }
    const sideB = { en: 'Side B', tc: 'Side B', sc: 'Side B' }
    const direction = buildRouteDirectionTimetable(INDEX, 'ctb|77|O|1', 'O', {
      variants: [
        { bound: 'O', serviceType: '1', origin: sideA, destination: sideB },
        { bound: 'O', serviceType: '2', origin: sideA, destination: sideB },
      ],
    })!
    expect(direction.main?.src).toEqual(['A', 'B', 'C'])
    expect(direction.main?.freqSrc).toEqual([1])
    expect(direction.main?.depBySrc).toEqual({
      '2': { origin: 'SIDE TERMINUS', departures: { sunday: [420, 450] } },
    })
    expect(scheduleForStop(direction.main!, null, 'sunday').departureGroups).toEqual([
      { origin: 'SIDE TERMINUS', departures: [420, 450] },
    ])
  })

  it('filters embedded extras by the stop coverage of their route id', () => {
    const all = buildRouteDirectionTimetable(INDEX, 'gmb|8|O|1', 'O')!
    expect(
      all.specials.map((entry) => (entry.kind === 'extra' ? entry.origin : entry.serviceType))
    ).toEqual(['SERVED ORIGIN', 'UNSERVED ORIGIN'])

    const atA = buildRouteDirectionTimetable(INDEX, 'gmb|8|O|1', 'O', { stopId: 'STOP_A' })!
    expect(atA.specials.map((entry) => (entry.kind === 'extra' ? entry.origin : ''))).toEqual([
      'SERVED ORIGIN',
    ])
    expect(atA.specials[0]?.schedule.departures).toEqual({ monday: [500] })

    const atB = buildRouteDirectionTimetable(INDEX, 'gmb|8|O|1', 'O', { stopId: 'STOP_B' })!
    expect(atB.specials.map((entry) => (entry.kind === 'extra' ? entry.origin : ''))).toEqual([
      'UNSERVED ORIGIN',
    ])
  })

  it('keeps both bounds, keys, preferred region info and stop notes in variant metadata', () => {
    const first = { en: 'First Region', tc: 'First Region', sc: 'First Region' }
    const second = { en: 'Second Region', tc: 'Second Region', sc: 'Second Region' }
    const inbound = { en: 'Inbound Origin', tc: 'Inbound Origin', sc: 'Inbound Origin' }
    const dest = { en: 'Destination', tc: 'Destination', sc: 'Destination' }
    const infos: Record<string, TimetableRouteInfoSource> = {
      'kmb|1A|O|1|G1': {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        gtfsId: 'G1',
        origin: first,
        destination: dest,
      },
      'kmb|1A|O|1|G2': {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        gtfsId: 'G2',
        origin: second,
        destination: dest,
      },
      'kmb|1A|I|1|G2': {
        co: 'kmb',
        route: '1A',
        bound: 'I',
        serviceType: '1',
        gtfsId: 'G2',
        origin: inbound,
        destination: dest,
      },
      'kmb|1A|O|2|G2': {
        co: 'kmb',
        route: '1A',
        bound: 'O',
        serviceType: '2',
        gtfsId: 'G2',
        origin: second,
        destination: dest,
      },
      'ctb|1A|O|1|G2': {
        co: 'ctb',
        route: '1A',
        bound: 'O',
        serviceType: '1',
        gtfsId: 'G2',
        origin: inbound,
        destination: dest,
      },
      'kmb|99|O|1': {
        route: '99',
        bound: 'O',
        serviceType: '1',
        origin: first,
        destination: dest,
      },
    }
    const note = { kind: 'via' as const, stops: ['Via Stop'], total: 1 }
    const variants = buildTimetableVariantInfos(
      'kmb|1A|O|1|G2',
      infos,
      new Map([['kmb|1A|O|2|G2', note]])
    )
    expect(variants.map((variant) => variant.key)).toEqual([
      'kmb|1A|O|1|G2',
      'kmb|1A|I|1|G2',
      'kmb|1A|O|2|G2',
    ])
    expect(variants[0]?.origin).toEqual(second)
    expect(variants[1]?.origin).toEqual(inbound)
    expect(variants[2]?.stopNote).toEqual(note)
  })

  it('tracks direction availability from the index', () => {
    const outbound = buildRouteDirectionTimetable(INDEX, 'kmb|603|O|1', 'O')!
    const inbound = buildRouteDirectionTimetable(INDEX, 'kmb|603|O|1', 'I')!
    expect(outbound.available).toBe(true)
    expect(inbound.available).toBe(false)
    expect(inbound.main).toBeNull()
  })
})
