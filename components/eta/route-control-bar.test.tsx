'use client'

import { act, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  RouteControlBar,
  RouteVariantSelect,
  type RouteControlOption,
} from '@/components/eta/route-control-bar'
import { render } from '@/lib/test-utils'

const OPTIONS: RouteControlOption[] = [
  {
    key: 'kmb|14D|O|1',
    co: 'kmb',
    bound: 'O',
    serviceType: '1',
    operators: ['kmb'],
    origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
    destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
  },
  {
    key: 'kmb|14D|I|1',
    co: 'kmb',
    bound: 'I',
    serviceType: '1',
    operators: ['kmb'],
    origin: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
    destination: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
  },
  {
    key: 'kmb|14D|O|2',
    co: 'kmb',
    bound: 'O',
    serviceType: '2',
    operators: ['kmb'],
    origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
    destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
  },
]

describe('RouteVariantSelect', () => {
  it('shows the current direction and destination on the trigger', () => {
    const { getByRole, unmount } = render(
      <RouteVariantSelect
        lang="en"
        options={OPTIONS}
        currentKey={OPTIONS[0]!.key}
        onSelect={() => {}}
      />
    )
    expect(getByRole('button', { name: 'Outbound Choi Hung' })).not.toBeNull()
    unmount()
  })

  it('opens the variant menu and selects another option', () => {
    const onSelect = vi.fn()
    const { getByRole, getAllByRole, queryByRole, unmount } = render(
      <RouteVariantSelect
        lang="en"
        options={OPTIONS}
        currentKey={OPTIONS[0]!.key}
        onSelect={onSelect}
      />
    )
    fireEvent.click(getByRole('button', { name: 'Outbound Choi Hung' }))
    const items = getAllByRole('option')
    expect(items).toHaveLength(3)
    expect(items[0]!.getAttribute('aria-selected')).toBe('true')
    fireEvent.click(items[1]!)
    expect(onSelect).toHaveBeenCalledWith(OPTIONS[1])
    expect(queryByRole('listbox')).toBeNull()
    unmount()
  })

  it('disables the trigger when there is only one variant', () => {
    const { getByRole, queryByRole, unmount } = render(
      <RouteVariantSelect
        lang="en"
        options={[OPTIONS[0]!]}
        currentKey={OPTIONS[0]!.key}
        onSelect={() => {}}
      />
    )
    expect(
      getByRole('button', { name: 'Outbound Choi Hung' }).getAttribute('disabled')
    ).not.toBeNull()
    fireEvent.click(getByRole('button', { name: 'Outbound Choi Hung' }))
    expect(queryByRole('listbox')).toBeNull()
    unmount()
  })

  it('groups normal and special departures with a divider and special subtitles', () => {
    const options: RouteControlOption[] = [
      {
        key: 'ctb|A26|O|1|1000459',
        co: 'ctb',
        bound: 'O',
        serviceType: '1',
        operators: ['ctb'],
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
        destination: {
          en: 'Airport (Ground Transportation Centre)',
          tc: '機場 (地面運輸中心)',
          sc: '机场 (地面运输中心)',
        },
      },
      {
        key: 'ctb|A26|O|2|1000462',
        co: 'ctb',
        bound: 'O',
        serviceType: '2',
        operators: ['ctb'],
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
        destination: {
          en: 'Airport (Ground Transportation Centre)',
          tc: '機場 (地面運輸中心)',
          sc: '机场 (地面运输中心)',
        },
        stopNote: { kind: 'via', stops: ['Cathay Pacific City'], total: 1 },
      },
      {
        key: 'ctb|A26|O|4|1000463',
        co: 'ctb',
        bound: 'O',
        serviceType: '4',
        operators: ['ctb'],
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
        destination: {
          en: 'Airport (Ground Transportation Centre)',
          tc: '機場 (地面運輸中心)',
          sc: '机场 (地面运输中心)',
        },
        stopNote: { kind: 'via', stops: ['Cathay Pacific City', 'AsiaWorld-Expo'], total: 2 },
      },
    ]

    const { getByRole, getByText, unmount } = render(
      <RouteVariantSelect
        lang="en"
        options={options}
        currentKey={options[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(getByRole('button', { name: /Outbound Airport/ }))

    expect(getByRole('group', { name: 'Normal departures' })).not.toBeNull()
    const specialGroup = getByRole('group', { name: 'Special departures' })
    expect(specialGroup.className).toContain('border-t')
    expect(getByText('Normal departures')).not.toBeNull()
    expect(getByText('Special departures')).not.toBeNull()
    expect(getByText('Via Cathay Pacific City')).not.toBeNull()
    expect(getByText('Via Cathay Pacific City and AsiaWorld-Expo')).not.toBeNull()

    const listbox = getByRole('listbox')
    expect(listbox.parentElement?.className).toContain('w-max')
    expect(listbox.parentElement?.className).not.toContain('--radix-popover-trigger-width')
    const optionText = getByText('Via Cathay Pacific City and AsiaWorld-Expo')
    expect(optionText.className).toContain('break-words')
    expect(optionText.className).not.toContain('truncate')
    unmount()
  })

  it('summarises long differences instead of listing every changed stop', () => {
    const options: RouteControlOption[] = [
      {
        key: 'kmb|213X|O|1|8352',
        co: 'kmb',
        bound: 'O',
        serviceType: '1',
        operators: ['kmb'],
        origin: { en: 'On Tai (South)', tc: '安泰(南)', sc: '安泰(南)' },
        destination: { en: 'Tsim Sha Tsui (Circular)', tc: '尖沙咀(循環線)', sc: '尖沙咀(循环线)' },
      },
      {
        key: 'kmb|213X|O|2|8643',
        co: 'kmb',
        bound: 'O',
        serviceType: '2',
        operators: ['kmb'],
        origin: { en: 'On Tai (South)', tc: '安泰(南)', sc: '安泰(南)' },
        destination: { en: 'Tsim Sha Tsui (Circular)', tc: '尖沙咀(循環線)', sc: '尖沙咀(循环线)' },
        stopNote: {
          kind: 'skips',
          stops: ['Lok Wah South Estate', 'Amoy Gardens'],
          total: 11,
        },
      },
      {
        key: 'kmb|213X|O|3|8644',
        co: 'kmb',
        bound: 'O',
        serviceType: '3',
        operators: ['kmb'],
        origin: { en: 'On Tai (South)', tc: '安泰(南)', sc: '安泰(南)' },
        destination: { en: 'Tsim Sha Tsui (Circular)', tc: '尖沙咀(循環線)', sc: '尖沙咀(循环线)' },
        stopNote: { kind: 'skips', stops: ['Amoy Gardens', 'Lok Wah South Estate'], total: 2 },
      },
      {
        key: 'kmb|213X|O|4|8645',
        co: 'kmb',
        bound: 'O',
        serviceType: '4',
        operators: ['kmb'],
        origin: { en: 'On Tai (South)', tc: '安泰(南)', sc: '安泰(南)' },
        destination: { en: 'Tsim Sha Tsui (Circular)', tc: '尖沙咀(循環線)', sc: '尖沙咀(循环线)' },
        stopNote: {
          kind: 'via',
          stops: ['Stop A', 'Stop B'],
          total: 5,
        },
      },
      {
        key: 'kmb|213X|O|5|8646',
        co: 'kmb',
        bound: 'O',
        serviceType: '5',
        operators: ['kmb'],
        origin: { en: 'Park Central', tc: '將軍澳中心', sc: '将军澳中心' },
        destination: { en: 'Tsim Sha Tsui (Circular)', tc: '尖沙咀(循環線)', sc: '尖沙咀(环线)' },
        stopNote: { kind: 'origin', stops: ['Park Central'], total: 1 },
      },
    ]

    const { getByRole, getByText, unmount } = render(
      <RouteVariantSelect
        lang="en"
        options={options}
        currentKey={options[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(getByRole('button', { name: /Outbound Tsim Sha Tsui/ }))

    expect(getByText('Skips Lok Wah South Estate and Amoy Gardens plus 9 more')).not.toBeNull()
    expect(getByText('Skips Amoy Gardens and Lok Wah South Estate')).not.toBeNull()
    expect(getByText('Via Stop A and Stop B plus 3 more')).not.toBeNull()
    expect(getByText('Departs from Park Central')).not.toBeNull()
    unmount()
  })

  it('renders a later start combined with skipped stops', () => {
    const options: RouteControlOption[] = [
      {
        key: 'kmb|X42C|O|1',
        co: 'kmb',
        bound: 'O',
        serviceType: '1',
        operators: ['kmb'],
        origin: { en: 'Tsing Yi (Cheung Hang Estate)', tc: '青衣(長亨邨)', sc: '青衣(长亨邨)' },
        destination: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
      },
      {
        key: 'kmb|X42C|O|2',
        co: 'kmb',
        bound: 'O',
        serviceType: '2',
        operators: ['kmb'],
        origin: { en: 'Hong Cheung House', tc: '長康邨康祥樓', sc: '长康邨康祥楼' },
        destination: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
        stopNote: {
          kind: 'skips',
          origin: 'Hong Cheung House',
          stops: ['Ching Fu Court'],
          total: 1,
        },
      },
    ]

    const en = render(
      <RouteVariantSelect
        lang="en"
        options={options}
        currentKey={options[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(en.getByRole('button', { name: /Outbound Yau Tong/ }))
    expect(en.getByText('Departs from Hong Cheung House, skips Ching Fu Court')).not.toBeNull()
    en.unmount()

    const tcOptions = options.map((option) =>
      option.stopNote
        ? {
            ...option,
            stopNote: {
              ...option.stopNote,
              origin: '長康邨康祥樓',
              stops: ['青富苑'],
            },
          }
        : option
    )
    const tc = render(
      <RouteVariantSelect
        lang="tc"
        options={tcOptions}
        currentKey={tcOptions[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(tc.getByRole('button', { name: /去程 油塘/ }))
    expect(tc.getByText('由長康邨康祥樓開出，不經青富苑')).not.toBeNull()
    tc.unmount()
  })

  it('renders origin plus via and overflow counts in en and tc', () => {
    const options: RouteControlOption[] = [
      {
        key: 'kmb|14D|O|1',
        co: 'kmb',
        bound: 'O',
        serviceType: '1',
        operators: ['kmb'],
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
        destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
      },
      {
        key: 'kmb|14D|O|2',
        co: 'kmb',
        bound: 'O',
        serviceType: '2',
        operators: ['kmb'],
        origin: { en: 'Hong Cheung House', tc: '長康邨康祥樓', sc: '长康邨康祥楼' },
        destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
        stopNote: {
          kind: 'via',
          origin: 'Hong Cheung House',
          stops: ['Cathay Pacific City'],
          total: 1,
        },
      },
      {
        key: 'kmb|14D|O|3',
        co: 'kmb',
        bound: 'O',
        serviceType: '3',
        operators: ['kmb'],
        origin: { en: 'Park Central', tc: '將軍澳中心', sc: '将军澳中心' },
        destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
        stopNote: {
          kind: 'via',
          origin: 'Park Central',
          stops: ['Stop A', 'Stop B'],
          total: 5,
        },
      },
      {
        key: 'kmb|14D|O|4',
        co: 'kmb',
        bound: 'O',
        serviceType: '4',
        operators: ['kmb'],
        origin: { en: 'Park Central', tc: '將軍澳中心', sc: '将军澳中心' },
        destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
        stopNote: {
          kind: 'skips',
          origin: 'Park Central',
          stops: ['Stop C', 'Stop D'],
          total: 4,
        },
      },
    ]

    const en = render(
      <RouteVariantSelect
        lang="en"
        options={options}
        currentKey={options[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(en.getByRole('button', { name: /Outbound Choi Hung/ }))
    expect(en.getByText('Departs from Hong Cheung House, via Cathay Pacific City')).not.toBeNull()
    expect(
      en.getByText('Departs from Park Central, via Stop A and Stop B plus 3 more')
    ).not.toBeNull()
    expect(
      en.getByText('Departs from Park Central, skips Stop C and Stop D plus 2 more')
    ).not.toBeNull()
    en.unmount()

    const tcOptions = options.map((option) =>
      option.stopNote
        ? {
            ...option,
            stopNote: {
              ...option.stopNote,
              origin:
                option.stopNote.origin === 'Hong Cheung House' ? '長康邨康祥樓' : '將軍澳中心',
              stops: option.stopNote.stops.map((stop) =>
                stop === 'Cathay Pacific City' ? '國泰城' : stop
              ),
            },
          }
        : option
    )
    const tc = render(
      <RouteVariantSelect
        lang="tc"
        options={tcOptions}
        currentKey={tcOptions[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(tc.getByRole('button', { name: /去程 彩虹/ }))
    expect(tc.getByText('由長康邨康祥樓開出，途經國泰城')).not.toBeNull()
    expect(tc.getByText('由將軍澳中心開出，途經Stop A及Stop B等共 5 個車站')).not.toBeNull()
    expect(tc.getByText('由將軍澳中心開出，不經Stop C及Stop D等共 4 個車站')).not.toBeNull()
    tc.unmount()
  })

  it('renders both via and skipped stops in one note', () => {
    const options: RouteControlOption[] = [
      {
        key: 'kmb|B1|O|1',
        co: 'kmb',
        bound: 'O',
        serviceType: '1',
        operators: ['kmb'],
        origin: { en: 'Tin Tsz', tc: '天慈', sc: '天慈' },
        destination: { en: 'Lok Ma Chau', tc: '落馬洲', sc: '落马洲' },
      },
      {
        key: 'kmb|B1|O|6',
        co: 'kmb',
        bound: 'O',
        serviceType: '6',
        operators: ['kmb'],
        origin: { en: 'Tin Tsz', tc: '天慈', sc: '天慈' },
        destination: { en: 'Lok Ma Chau', tc: '落馬洲', sc: '落马洲' },
        stopNote: {
          kind: 'via',
          stops: ['Stop A', 'Stop B'],
          total: 5,
          skipped: { stops: ['Stop C', 'Stop D'], total: 4 },
        },
      },
      {
        key: 'kmb|B1|O|7',
        co: 'kmb',
        bound: 'O',
        serviceType: '7',
        operators: ['kmb'],
        origin: { en: 'Park Central', tc: '將軍澳中心', sc: '将军澳中心' },
        destination: { en: 'Lok Ma Chau', tc: '落馬洲', sc: '落马洲' },
        stopNote: {
          kind: 'via',
          origin: 'Park Central',
          stops: ['Stop E'],
          total: 1,
          skipped: { stops: ['Stop F'], total: 1 },
        },
      },
    ]

    const en = render(
      <RouteVariantSelect
        lang="en"
        options={options}
        currentKey={options[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(en.getByRole('button', { name: /Outbound Lok Ma Chau/ }))
    expect(
      en.getByText('Via Stop A and Stop B plus 3 more; Skips Stop C and Stop D plus 2 more')
    ).not.toBeNull()
    expect(en.getByText('Departs from Park Central, via Stop E; Skips Stop F')).not.toBeNull()
    en.unmount()

    const tcOptions = options.map((option) =>
      option.stopNote
        ? {
            ...option,
            stopNote: {
              ...option.stopNote,
              ...(option.stopNote.origin ? { origin: '將軍澳中心' } : {}),
            },
          }
        : option
    )
    const tc = render(
      <RouteVariantSelect
        lang="tc"
        options={tcOptions}
        currentKey={tcOptions[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(tc.getByRole('button', { name: /去程 落馬洲/ }))
    expect(
      tc.getByText('途經Stop A及Stop B等共 5 個車站，不經Stop C及Stop D等共 4 個車站')
    ).not.toBeNull()
    expect(tc.getByText('由將軍澳中心開出，途經Stop E，不經Stop F')).not.toBeNull()
    tc.unmount()
  })

  it('renders the remaining stop count in tc and sc overflow labels', () => {
    const options: RouteControlOption[] = [
      {
        key: 'kmb|14D|O|1',
        co: 'kmb',
        bound: 'O',
        serviceType: '1',
        operators: ['kmb'],
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
        destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
      },
      {
        key: 'kmb|14D|O|2',
        co: 'kmb',
        bound: 'O',
        serviceType: '2',
        operators: ['kmb'],
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
        destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
        stopNote: { kind: 'via', stops: ['Stop A', 'Stop B'], total: 5 },
      },
      {
        key: 'kmb|14D|O|3',
        co: 'kmb',
        bound: 'O',
        serviceType: '3',
        operators: ['kmb'],
        origin: { en: 'Yau Tong', tc: '油塘', sc: '油塘' },
        destination: { en: 'Choi Hung', tc: '彩虹', sc: '彩虹' },
        stopNote: { kind: 'skips', stops: ['Stop C', 'Stop D'], total: 4 },
      },
    ]

    const tc = render(
      <RouteVariantSelect
        lang="tc"
        options={options}
        currentKey={options[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(tc.getByRole('button', { name: /去程 彩虹/ }))
    expect(tc.getByText('途經Stop A及Stop B等共 5 個車站')).not.toBeNull()
    expect(tc.getByText('不經Stop C及Stop D等共 4 個車站')).not.toBeNull()
    tc.unmount()

    const sc = render(
      <RouteVariantSelect
        lang="sc"
        options={options}
        currentKey={options[0]!.key}
        onSelect={() => {}}
      />
    )
    fireEvent.click(sc.getByRole('button', { name: /去程 彩虹/ }))
    expect(sc.getByText('途经Stop A和Stop B等共 5 个车站')).not.toBeNull()
    expect(sc.getByText('不经Stop C和Stop D等共 4 个车站')).not.toBeNull()
    sc.unmount()
  })
})

describe('RouteControlBar', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('lays out the buttons at 2:1:1 with labels shown when the destination fits', () => {
    const { getByRole, unmount } = render(
      <RouteControlBar
        lang="en"
        options={OPTIONS}
        currentKey={OPTIONS[0]!.key}
        onSelect={() => {}}
        variantKey="kmb|14D|O|1"
        onSave={() => {}}
      />
    )
    const trigger = getByRole('button', { name: 'Outbound Choi Hung' })
    expect(trigger.className).toContain('flex-[2_1_0%]')
    // No headway index loads in tests, so the timetable holds its 1-share
    // slot as a disabled placeholder instead of vanishing.
    const schedule = getByRole('button', { name: 'Timetable' })
    expect(schedule.getAttribute('disabled')).not.toBeNull()
    expect(schedule.className).toContain('flex-[1_1_0%]')
    // jsdom has no layout, so nothing overflows and both labels stay visible.
    const scheduleLabel = Array.from(schedule.querySelectorAll('span')).find((span) =>
      span.textContent?.includes('Timetable')
    )
    expect(scheduleLabel?.className ?? '').not.toContain('hidden')
    const save = getByRole('button', { name: 'Save' })
    expect(save.className).toContain('flex-[1_1_0%]')
    const label = Array.from(save.querySelectorAll('span')).find((span) =>
      span.textContent?.includes('Save')
    )
    expect(label?.className ?? '').not.toContain('hidden')
    expect(label?.className ?? '').not.toContain('truncate')
    unmount()
  })

  it('splits the row evenly with labels visible when the variant picker is hidden', () => {
    const { getByRole, queryByRole, unmount } = render(
      <RouteControlBar
        lang="en"
        options={OPTIONS}
        currentKey={OPTIONS[0]!.key}
        onSelect={() => {}}
        showVariantSelect={false}
        variantKey="kmb|14D|O|1"
        onSave={() => {}}
      />
    )
    expect(queryByRole('button', { name: 'Outbound Choi Hung' })).toBeNull()
    const schedule = getByRole('button', { name: 'Timetable' })
    const save = getByRole('button', { name: 'Save' })
    expect(schedule.className).toContain('flex-[1_1_0%]')
    expect(save.className).toContain('flex-[1_1_0%]')
    const scheduleLabel = Array.from(schedule.querySelectorAll('span')).find((span) =>
      span.textContent?.includes('Timetable')
    )
    expect(scheduleLabel?.className ?? '').not.toContain('hidden')
    const label = Array.from(save.querySelectorAll('span')).find((span) =>
      span.textContent?.includes('Save')
    )
    expect(label?.className ?? '').not.toContain('hidden')
    unmount()
  })

  it('hides the side labels while the destination truncates, then restores them', () => {
    // jsdom has neither layout nor ResizeObserver: stub the observer and fake
    // the measurements the bar reads.
    const callbacks: Array<() => void> = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          callbacks.push(callback)
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    const { getByRole, getByText, unmount } = render(
      <RouteControlBar
        lang="en"
        options={OPTIONS}
        currentKey={OPTIONS[0]!.key}
        onSelect={() => {}}
        variantKey="kmb|14D|O|1"
        onSave={() => {}}
      />
    )
    const destination = getByText('Choi Hung')
    const buttonOf = (name: string) => getByRole('button', { name })
    const labelOf = (name: string) =>
      Array.from(buttonOf(name).querySelectorAll('span')).find((span) =>
        span.textContent?.includes(name)
      )!
    const fakeDestination = (clientWidth: number) => {
      Object.defineProperty(destination, 'scrollWidth', { value: 300, configurable: true })
      Object.defineProperty(destination, 'clientWidth', { value: clientWidth, configurable: true })
    }
    const fakeSides = (width: number) => {
      for (const button of [buttonOf('Timetable'), buttonOf('Save')]) {
        Object.defineProperty(button, 'offsetWidth', { value: width, configurable: true })
      }
    }

    // Destination overflows while expanded: both buttons collapse to icons
    // and drop their 1-share claim, but keep their names.
    fakeSides(100)
    fakeDestination(120)
    act(() => {
      for (const callback of callbacks) callback()
    })
    expect(labelOf('Timetable').className).toContain('hidden')
    expect(labelOf('Save').className).toContain('hidden')
    expect(buttonOf('Timetable').className).toContain('flex-none')
    expect(buttonOf('Save').className).toContain('flex-none')
    expect(buttonOf('Timetable')).not.toBeNull()
    expect(buttonOf('Save')).not.toBeNull()

    // Slightly more room, still short of handing the recorded 112px back:
    // stays collapsed instead of flapping.
    fakeSides(44)
    fakeDestination(310)
    act(() => {
      for (const callback of callbacks) callback()
    })
    expect(labelOf('Timetable').className).toContain('hidden')
    expect(labelOf('Save').className).toContain('hidden')

    // Room covers the recorded widths with room to spare: labels return and
    // the 2:1:1 split is restored.
    fakeDestination(500)
    act(() => {
      for (const callback of callbacks) callback()
    })
    expect(labelOf('Timetable').className).not.toContain('hidden')
    expect(labelOf('Save').className).not.toContain('hidden')
    expect(buttonOf('Save').className).toContain('flex-[1_1_0%]')
    unmount()
  })
})
