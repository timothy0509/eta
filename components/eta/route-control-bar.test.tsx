'use client'

import { fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  RouteControlBar,
  RouteVariantSelect,
  type RouteControlOption,
} from '@/components/eta/route-control-bar'
import { fetchRouteNotices } from '@/lib/eta/route-notices'
import { render } from '@/lib/test-utils'

vi.mock('@/lib/eta/route-notices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/eta/route-notices')>()
  return {
    ...actual,
    fetchRouteNotices: vi.fn(),
  }
})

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

const CTB_OPTIONS: RouteControlOption[] = [
  {
    key: 'ctb|720|O|1',
    co: 'ctb',
    bound: 'O',
    serviceType: '1',
    operators: ['ctb'],
    origin: { en: 'Sai Wan Ho', tc: '西灣河', sc: '西湾河' },
    destination: { en: 'Central', tc: '中環', sc: '中环' },
  },
]

const NOTICE = {
  id: 'LCK2611-006',
  title: {
    en: 'Bus Stop Temporary Relocation',
    tc: '巴士站暫時遷移',
    sc: '巴士站暂时迁移',
  },
  url: 'https://app.kmb.hk/app1933/Route/route_notice_record/1.pdf',
}

describe('RouteControlBar', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('renders only the route selector and info button in the top controls', () => {
    const { getByRole, queryByRole, unmount } = render(
      <RouteControlBar
        lang="en"
        options={OPTIONS}
        currentKey={OPTIONS[0]!.key}
        onSelect={() => {}}
        variantKey="kmb|14D|O|1"
        onSave={() => {}}
        route="14D"
      />
    )

    expect(getByRole('button', { name: 'Outbound Choi Hung' })).not.toBeNull()
    expect(getByRole('button', { name: 'Route details' })).not.toBeNull()
    expect(queryByRole('button', { name: 'Timetable' })).toBeNull()
    expect(queryByRole('button', { name: 'Save' })).toBeNull()
    unmount()
  })

  it('opens KMB route info with timetable and notices tabs plus the save button', async () => {
    vi.mocked(fetchRouteNotices).mockResolvedValue([NOTICE])
    const onSave = vi.fn()
    const { getByRole, findByRole, unmount } = render(
      <RouteControlBar
        lang="en"
        options={OPTIONS}
        currentKey={OPTIONS[0]!.key}
        onSelect={() => {}}
        variantKey="kmb|14D|O|1"
        onSave={onSave}
        co="kmb"
        operators={['kmb']}
        route="14D"
      />
    )

    fireEvent.click(getByRole('button', { name: 'Route details' }))

    expect(getByRole('tab', { name: /Timetable/ })).not.toBeNull()
    expect(getByRole('tab', { name: /Notices/ })).not.toBeNull()
    expect(getByRole('tab', { name: /Timetable/ }).className).toContain('text-on-primary')
    expect(getByRole('tablist').querySelector('.ui-indicator-slide')).not.toBeNull()
    fireEvent.click(getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledTimes(1)

    fireEvent.click(getByRole('tab', { name: /Notices/ }))
    const link = await findByRole('link', { name: /Bus Stop Temporary Relocation/ })
    expect(link.getAttribute('href')).toBe(NOTICE.url)
    unmount()
  })

  it('shows the timetable directly without tabs for CTB routes', () => {
    const { getByRole, queryByRole, unmount } = render(
      <RouteControlBar
        lang="en"
        options={CTB_OPTIONS}
        currentKey={CTB_OPTIONS[0]!.key}
        onSelect={() => {}}
        variantKey="ctb|720|O|1"
        onSave={() => {}}
        co="ctb"
        operators={['ctb']}
        route="720"
      />
    )

    fireEvent.click(getByRole('button', { name: 'Route details' }))

    expect(queryByRole('tab')).toBeNull()
    expect(getByRole('heading', { name: 'Route details' })).not.toBeNull()
    expect(getByRole('button', { name: 'Save' })).not.toBeNull()
    unmount()
  })

  it('treats LWB routes as having notice tabs', () => {
    const lwbOptions: RouteControlOption[] = [
      { ...OPTIONS[0]!, key: 'lwb|A31|O|1', co: 'lwb', operators: ['lwb'] },
    ]
    const { getByRole, unmount } = render(
      <RouteControlBar
        lang="en"
        options={lwbOptions}
        currentKey={lwbOptions[0]!.key}
        onSelect={() => {}}
        variantKey="lwb|A31|O|1"
        onSave={() => {}}
        co="lwb"
        operators={['lwb']}
        route="A31"
      />
    )

    fireEvent.click(getByRole('button', { name: 'Route details' }))
    expect(getByRole('tab', { name: /Notices/ })).not.toBeNull()
    unmount()
  })
})
