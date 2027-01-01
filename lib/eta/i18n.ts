import * as React from 'react'
import type { UiLanguage } from '@/lib/eta/types'

// ============================================================================
// Centralized translation dictionary
// ============================================================================

type TranslationEntry = {
  en: string
  tc: string
  sc: string
}

const common: Record<string, TranslationEntry> = {
  views: { en: 'Views', tc: '看板', sc: '看板' },
  settings: { en: 'Settings', tc: '設定', sc: '设定' },
  routes: { en: 'Routes', tc: '路線', sc: '路线' },
  stops: { en: 'Stops', tc: '車站', sc: '车站' },
  nearby: { en: 'Nearby', tc: '附近', sc: '附近' },
  theme: { en: 'Theme', tc: '主題', sc: '主题' },
  appearance: { en: 'Appearance', tc: '外觀', sc: '外观' },
  language: { en: 'Language', tc: '語言', sc: '语言' },
  autoRefresh: { en: 'Auto Refresh', tc: '自動刷新', sc: '自动刷新' },
  themeLight: { en: 'Light', tc: '淺色', sc: '浅色' },
  themeDark: { en: 'Dark', tc: '深色', sc: '深色' },
  themeSystem: { en: 'System', tc: '系統', sc: '系统' },
  off: { en: 'Off', tc: '關閉', sc: '关闭' },
  toggleTheme: { en: 'Toggle theme', tc: '切換主題', sc: '切换主题' },
  refresh: { en: 'Refresh', tc: '重新整理', sc: '刷新' },
  transportMode: { en: 'Transport mode', tc: '交通工具', sc: '交通工具' },
  sections: { en: 'Sections', tc: '分頁', sc: '分页' },
  modeBus: { en: 'Bus', tc: '巴士', sc: '巴士' },
  modeMtr: { en: 'MTR', tc: '港鐵', sc: '港铁' },
  modeLrt: { en: 'Light Rail', tc: '輕鐵', sc: '轻铁' },
  inbound: { en: 'Inbound', tc: '回程', sc: '回程' },
  outbound: { en: 'Outbound', tc: '去程', sc: '去程' },
  sharedSearch: { en: 'Shared search', tc: '分享的搜尋', sc: '分享的搜索' },
  noResults: { en: 'No results.', tc: '沒有結果。', sc: '没有结果。' },
  tryAgain: { en: 'Try again', tc: '再試一次', sc: '再试一次' },
  backHome: { en: 'Back to home', tc: '返回主頁', sc: '返回主页' },
  wentWrong: { en: 'Something went wrong', tc: '發生錯誤', sc: '发生错误' },
  wentWrongHint: {
    en: 'The page hit an unexpected error. Try again, or refresh the page if the issue persists.',
    tc: '頁面發生未預期的錯誤。請再試一次，若問題持續請重新整理頁面。',
    sc: '页面发生未预期的错误。请再试一次，若问题持续请刷新页面。',
  },
  pageNotFound: { en: 'Page not found', tc: '找不到頁面', sc: '找不到页面' },
  pageNotFoundHint: {
    en: 'We could not find the page you are looking for.',
    tc: '找不到你要的頁面。',
    sc: '找不到你要的页面。',
  },
  save: { en: 'Save', tc: '收藏', sc: '收藏' },
  selectStop: {
    en: 'Select a stop to load ETAs.',
    tc: '選擇車站以載入到站時間',
    sc: '选择车站以载入到站时间',
  },
  noScheduledBuses: { en: 'No scheduled buses', tc: '暫時沒有預定班次', sc: '暂时没有预定班次' },
  stale: { en: 'Stale', tc: '未更新', sc: '未更新' },
  routeDetails: { en: 'Route details', tc: '路線詳情', sc: '路线详情' },
  routeAndStopDetails: { en: 'Route and stop details', tc: '路線及車站詳情', sc: '路线及车站详情' },
  stop: { en: 'Stop', tc: '車站', sc: '车站' },
  operator: { en: 'Operator', tc: '營辦商', sc: '营办商' },
  operatorAll: { en: 'All', tc: '全部', sc: '全部' },
  operatorFilterActive: {
    en: 'Operator: {count} selected',
    tc: '營辦商：已選 {count} 個',
    sc: '营办商：已选 {count} 个',
  },
  route: { en: 'Route', tc: '路線', sc: '路线' },
  fare: { en: 'Fare', tc: '車費', sc: '车费' },
  unknown: { en: 'Unknown', tc: '未知', sc: '未知' },
  mapUnavailable: {
    en: 'Map unavailable for this mode',
    tc: '此地圖模式不適用',
    sc: '此地图模式不适用',
  },
  details: { en: 'Details', tc: '詳情', sc: '详情' },
  now: { en: 'Now', tc: '即將到達', sc: '即将到达' },
  arriving: { en: 'Arriving', tc: '即將到達', sc: '即将到达' },
  minutes: { en: '{count} min', tc: '{count} 分', sc: '{count} 分' },
  back: { en: 'Back', tc: '返回', sc: '返回' },
  clear: { en: 'Clear', tc: '清除', sc: '清除' },
  map: { en: 'Map', tc: '地圖', sc: '地图' },
  desc: {
    en: 'Clean, fast ETAs for Hong Kong transit.',
    tc: '簡潔又快速的香港交通到站預報。',
    sc: '简洁又快速的香港交通到站预报。',
  },
  searchPin: {
    en: 'Search and pin your go-to stops.',
    tc: '搜尋並釘選常用車站。',
    sc: '搜索并钉选常用车站。',
  },
  refreshLocation: { en: 'Refresh location', tc: '重新整理位置', sc: '重新整理位置' },
  locating: { en: 'Locating…', tc: '正在定位…', sc: '正在定位…' },
  locationError: { en: 'Location error', tc: '定位失敗', sc: '定位失败' },
  locationDenied: {
    en: 'Location permission was denied. Enable it in your browser settings, then try again.',
    tc: '已拒絕定位權限，請在瀏覽器設定中開啟，然後再試一次。',
    sc: '已拒绝定位权限，请在浏览器设置中开启，然后再试一次。',
  },
  locationUnavailable: {
    en: 'Location is unavailable. Move somewhere with a clearer signal, then try again.',
    tc: '無法取得位置，請移到訊號較佳的地方再試一次。',
    sc: '无法取得位置，请移到信号较佳的地方再试一次。',
  },
  locationTimeout: {
    en: 'The location request timed out. Try again.',
    tc: '定位要求逾時，請再試一次。',
    sc: '定位要求超时，请再试一次。',
  },
  locationUnsupported: {
    en: 'This browser does not support location. Try a recent version of Chrome or Safari.',
    tc: '此瀏覽器不支援定位，請使用新版 Chrome 或 Safari。',
    sc: '此浏览器不支持定位，请使用新版 Chrome 或 Safari。',
  },
  enableLocation: { en: 'Enable location', tc: '開啟定位', sc: '开启定位' },
  noStopsNearby: {
    en: 'No stops found nearby.',
    tc: '附近沒有找到車站。',
    sc: '附近没有找到车站。',
  },
  nearbyStops: { en: 'Nearby stops', tc: '附近車站', sc: '附近车站' },
  searchRadius: { en: 'Search radius', tc: '搜尋半徑', sc: '搜索半径' },
  followLocation: { en: 'Follow location', tc: '跟隨位置', sc: '跟随位置' },
  stopFollowing: { en: 'Stop following', tc: '停止跟隨', sc: '停止跟随' },
  mapInteractive: {
    en: 'Interactive transit map; the same stops are listed below for keyboard and screen reader navigation.',
    tc: '可互動的交通地圖；下方列出相同車站，方便鍵盤及熒幕閱讀器操作。',
    sc: '可交互的交通地图；下方列出相同车站，方便键盘及屏幕阅读器操作。',
  },
  distance: { en: 'Distance', tc: '距離', sc: '距离' },
  allMtrLines: { en: 'All MTR lines', tc: '所有港鐵路線', sc: '所有港铁路线' },
  allLrtRoutes: { en: 'All Light Rail routes', tc: '所有輕鐵路線', sc: '所有轻铁路线' },
  loading: { en: 'Loading…', tc: '載入中…', sc: '载入中…' },
  viewEtas: { en: 'View ETAs', tc: '查看到站時間', sc: '查看到站时间' },
  updated: { en: 'Updated {time}', tc: '更新 {time}', sc: '更新 {time}' },
  updateFailed: {
    en: 'Update failed. Showing last results. ({error})',
    tc: '更新失敗。顯示上次結果。({error})',
    sc: '更新失败。显示上次结果。({error})',
  },
  searchStopTrigger: { en: 'Search stop name...', tc: '搜尋車站…', sc: '搜索车站…' },
  searchStopInput: { en: 'Type a stop name…', tc: '輸入車站名稱…', sc: '输入车站名称…' },
  searchStopAria: { en: 'Search stop name', tc: '搜尋車站', sc: '搜索车站' },
  searchStationTrigger: { en: 'Search station name…', tc: '搜尋車站…', sc: '搜索车站…' },
  searchStationInput: { en: 'Type a station name…', tc: '輸入車站名稱…', sc: '输入车站名称…' },
  searchStationAria: { en: 'Search station name', tc: '搜尋車站', sc: '搜索车站' },
  searchLrtTrigger: { en: 'Search LRT stop…', tc: '搜尋輕鐵站…', sc: '搜索轻铁站…' },
  searchLrtInput: { en: 'Type a stop name…', tc: '輸入車站名稱…', sc: '输入车站名称…' },
  searchLrtAria: { en: 'Search LRT stop', tc: '搜尋輕鐵站', sc: '搜索轻铁站' },
  searchGroupStops: { en: 'Stops', tc: '車站', sc: '车站' },
  searchGroupStations: { en: 'Stations', tc: '車站', sc: '车站' },
  searchContainsPrefix: { en: 'Contains: ', tc: '包含：', sc: '包含：' },
  searchContainsHint: {
    en: 'Search all stops whose name contains this text',
    tc: '搜尋所有名稱包含此文本的車站',
    sc: '搜索所有名称包含此文本的车站',
  },
  searchContainsHelp: {
    en: 'Type 3+ characters for "contains" search.',
    tc: '輸入 3 個以上字符以進行「包含」搜尋。',
    sc: '输入 3 个以上字符以进行“包含”搜索。',
  },
  stationCode: { en: 'Code', tc: '代號', sc: '代号' },
  stationLines: { en: 'Lines', tc: '路線', sc: '线路' },
  minutesUnit: { en: 'min', tc: '分', sc: '分钟' },
  pickStopForRoutes: {
    en: 'Pick a stop to see available routes.',
    tc: '請選擇車站以查看可用路線。',
    sc: '请选择车站以查看可用路线。',
  },
  scNotSupported: {
    en: 'Simplified Chinese is not supported for this mode',
    tc: '此模式不支援簡體中文',
    sc: '此模式不支持简体中文',
  },
  justNow: { en: 'just now', tc: '剛剛', sc: '刚刚' },
  minutesAgo: { en: '{minutes} min ago', tc: '{minutes} 分鐘前', sc: '{minutes} 分钟前' },
  hourAgo: { en: '{hours} hr ago', tc: '{hours} 小時前', sc: '{hours} 小时前' },
  hoursAgo: { en: '{hours} hrs ago', tc: '{hours} 小時前', sc: '{hours} 小时前' },
  stationWithId: { en: 'Station {id}', tc: '車站 {id}', sc: '车站 {id}' },
}

const kmb: Record<string, TranslationEntry> = {
  title: { en: 'Bus ETAs', tc: '巴士到站預報', sc: '巴士到站预报' },
  allRoutesAtStop: { en: 'All routes at this stop', tc: '此站所有路線', sc: '此站所有路线' },
  filtered: { en: 'Filtered:', tc: '篩選:', sc: '筛选:' },
  stopsLoaded: { en: 'stops loaded', tc: '個車站', sc: '个车站' },
  loadingMoreStops: {
    en: 'Loading more stops...',
    tc: '正在載入更多車站...',
    sc: '正在载入更多车站...',
  },
  allStopsLoaded: {
    en: 'All {count} stops loaded',
    tc: '已載入全部 {count} 個車站',
    sc: '已载入全部 {count} 个车站',
  },
  updateFailed: {
    en: 'Update failed. Showing last results. ({error})',
    tc: '更新失敗。顯示上次結果。({error})',
    sc: '更新失败。显示上次结果。({error})',
  },
  updated: { en: 'Updated {time}', tc: '更新 {time}', sc: '更新 {time}' },
  routeFilter: { en: 'Route Filter', tc: '路線篩選', sc: '路线筛选' },
  searchRouteNumberAndPlace: {
    en: 'Search route number or place…',
    tc: '搜尋路線編號或地點…',
    sc: '搜索路线编号或地点…',
  },
  searchBusRoutes: { en: 'Search bus routes', tc: '搜尋巴士路線', sc: '搜索巴士路线' },
  clearSearch: { en: 'Clear search', tc: '清除搜尋', sc: '清除搜索' },
  clearFilters: { en: 'Clear search and filters', tc: '清除搜尋及篩選', sc: '清除搜索及筛选' },
  routesFound: { en: '{count} routes', tc: '{count} 條路線', sc: '{count} 条路线' },
  noRoutesMatch: {
    en: 'No routes match "{query}".',
    tc: '沒有符合「{query}」的路線。',
    sc: '没有符合“{query}”的路线。',
  },
  via: { en: 'Via', tc: '途經', sc: '途经' },
  viaStops: { en: 'Via {stops}', tc: '途經{stops}', sc: '途经{stops}' },
  departsFrom: { en: 'Departs from {stop}', tc: '由{stop}開出', sc: '由{stop}开出' },
  departsFromVia: {
    en: 'Departs from {origin}, via {stops}',
    tc: '由{origin}開出，途經{stops}',
    sc: '由{origin}开出，途经{stops}',
  },
  departsFromViaMore: {
    en: 'Departs from {origin}, via {stops} plus {count} more',
    tc: '由{origin}開出，途經{stops}等共 {total} 個車站',
    sc: '由{origin}开出，途经{stops}等共 {total} 个车站',
  },
  departsFromSkips: {
    en: 'Departs from {origin}, skips {stops}',
    tc: '由{origin}開出，不經{stops}',
    sc: '由{origin}开出，不经{stops}',
  },
  departsFromSkipsMore: {
    en: 'Departs from {origin}, skips {stops} plus {count} more',
    tc: '由{origin}開出，不經{stops}等共 {total} 個車站',
    sc: '由{origin}开出，不经{stops}等共 {total} 个车站',
  },
  noteSeparator: { en: '; ', tc: '，', sc: '，' },
  viaStopsMore: {
    en: 'Via {stops} plus {count} more',
    tc: '途經{stops}等共 {total} 個車站',
    sc: '途经{stops}等共 {total} 个车站',
  },
  skippedStops: { en: 'Skips {stops}', tc: '不經{stops}', sc: '不经{stops}' },
  skippedStopsMore: {
    en: 'Skips {stops} plus {count} more',
    tc: '不經{stops}等共 {total} 個車站',
    sc: '不经{stops}等共 {total} 个车站',
  },
  loadMore: { en: 'Load more', tc: '載入更多', sc: '载入更多' },
  stops: { en: 'stops', tc: '個車站', sc: '个车站' },
  routeStops: { en: 'Route stops', tc: '路線車站', sc: '路线车站' },
  notices: { en: 'Notices', tc: '通告', sc: '通告' },
  noNotices: { en: 'No route notices', tc: '暫無路線通告', sc: '暂无路线通告' },
  fareDisplay: { en: 'Fare display', tc: '車費顯示', sc: '车费显示' },
  fareSections: { en: 'Fare sections', tc: '分段車費', sc: '分段车费' },
  fareByStop: { en: 'By boarding stop', tc: '按上車站', sc: '按上车点' },
  fareWeekday: { en: 'Weekday', tc: '平日', sc: '平日' },
  fareHoliday: { en: 'Holiday', tc: '假日', sc: '假日' },
  holidayFares: { en: 'Holiday fares', tc: '假日車費', sc: '假日车费' },
  fareFrom: { en: 'From', tc: '由', sc: '由' },
  fareFromStop: { en: 'Boarding stop', tc: '上車站', sc: '上车点' },
  faresFromStop: { en: 'Fares from this stop', tc: '此站車費', sc: '此站车费' },
  fareUpTo: { en: 'Up to {stop}', tc: '至 {stop}', sc: '至 {stop}' },
  showList: { en: 'Show list', tc: '顯示列表', sc: '显示列表' },
  hideList: { en: 'Hide list', tc: '隱藏列表', sc: '隐藏列表' },
  showMap: { en: 'Show map', tc: '顯示地圖', sc: '显示地图' },
  hideMap: { en: 'Hide map', tc: '隱藏地圖', sc: '隐藏地图' },
  showRouteSheet: {
    en: 'Show route details',
    tc: '顯示路線詳情',
    sc: '显示路线详情',
  },
  expandRouteSheet: {
    en: 'Expand route details',
    tc: '展開路線詳情',
    sc: '展开路线详情',
  },
  collapseRouteSheet: {
    en: 'Hide route details',
    tc: '隱藏路線詳情',
    sc: '隐藏路线详情',
  },
  operatorsSelected: { en: '{count} operators', tc: '{count} 個營辦商', sc: '{count} 个营办商' },
  selectedStops: { en: 'Selected stops', tc: '已選車站', sc: '已选车站' },
  bus: { en: 'Bus', tc: '巴士', sc: '巴士' },
  routes: { en: 'routes', tc: '條路線', sc: '条路线' },
  routeSingular: { en: 'route', tc: '條路線', sc: '条路线' },
  containsStops: {
    en: 'Stops containing "{query}"',
    tc: '包含「{query}」的車站',
    sc: '包含“{query}”的车站',
  },
  scheduleEveryMin: {
    en: 'Every ~{n} min · scheduled',
    tc: '約每 {n} 分鐘一班（預定）',
    sc: '约每 {n} 分钟一班（预定）',
  },
  scheduleEveryRange: {
    en: 'Every {min}-{max} min · scheduled',
    tc: '約每 {min}-{max} 分鐘一班（預定）',
    sc: '约每 {min}-{max} 分钟一班（预定）',
  },
  scheduleFirstLast: {
    en: 'First {first} · Last {last}',
    tc: '頭班 {first} · 尾班 {last}',
    sc: '头班 {first} · 尾班 {last}',
  },
  scheduleHolidayNote: {
    en: 'Holiday timetable applies',
    tc: '假日時間表適用',
    sc: '假日时间表适用',
  },
  scheduleTitle: { en: 'Timetable', tc: '時間表', sc: '时间表' },
  scheduleFullTitle: { en: 'Full timetable', tc: '完整時間表', sc: '完整时间表' },
  scheduleNoData: { en: 'No timetable available', tc: '暫無時間表', sc: '暂无时间表' },
  scheduleNow: { en: 'Now', tc: '現時', sc: '现时' },
  scheduleEveryRow: { en: 'Every ~{n} min', tc: '約每 {n} 分鐘一班', sc: '约每 {n} 分钟一班' },
  scheduleEveryRangeRow: {
    en: 'Every {min}-{max} min',
    tc: '約每 {min}-{max} 分鐘一班',
    sc: '约每 {min}-{max} 分钟一班',
  },
  scheduleToday: { en: 'Today', tc: '今日', sc: '今日' },
  scheduleDirection: { en: 'Direction', tc: '方向', sc: '方向' },
  scheduleSwitchDirection: {
    en: 'Switch to {direction} timetable',
    tc: '切換至{direction}時間表',
    sc: '切换至{direction}时间表',
  },
  scheduleDirectionUnavailable: {
    en: 'No timetable available for the other direction',
    tc: '另一方向暫無時間表',
    sc: '另一方向暂无时间表',
  },
  scheduleSpecial: { en: 'Special departures', tc: '特別班次', sc: '特别班次' },
  scheduleSpecialTimetables: {
    en: 'Special departure timetables',
    tc: '特別班次時間表',
    sc: '特别班次时间表',
  },
  scheduleSpecialService: {
    en: 'Special timetable {serviceType}',
    tc: '特別班次時間表 {serviceType}',
    sc: '特别班次时间表 {serviceType}',
  },
  scheduleExtraDeparturesFromTo: {
    en: 'Extra departures from {origin} to {destination}',
    tc: '由{origin}開往{destination}的額外班次',
    sc: '由{origin}开往{destination}的额外班次',
  },
  scheduleExtraDeparturesFrom: {
    en: 'Extra departures from {origin}',
    tc: '由{origin}開出的額外班次',
    sc: '由{origin}开出的额外班次',
  },
  scheduleNormal: { en: 'Normal departures', tc: '正常班次', sc: '正常班次' },
  scheduleFrequency: { en: 'Frequency', tc: '班次頻率', sc: '班次频率' },
  scheduleFirstBus: { en: 'First bus', tc: '頭班', sc: '头班' },
  scheduleLastBus: { en: 'Last bus', tc: '尾班', sc: '尾班' },
  scheduleDataDate: {
    en: 'Schedule data: {date}',
    tc: '時間表數據：{date}',
    sc: '时间表数据：{date}',
  },
  scheduleWeekday: { en: 'Weekdays', tc: '平日', sc: '平日' },
  scheduleMonday: { en: 'Mondays', tc: '星期一', sc: '星期一' },
  scheduleTuesday: { en: 'Tuesdays', tc: '星期二', sc: '星期二' },
  scheduleWednesday: { en: 'Wednesdays', tc: '星期三', sc: '星期三' },
  scheduleThursday: { en: 'Thursdays', tc: '星期四', sc: '星期四' },
  scheduleFriday: { en: 'Fridays', tc: '星期五', sc: '星期五' },
  scheduleSaturday: { en: 'Saturdays', tc: '星期六', sc: '星期六' },
  scheduleSunday: { en: 'Sundays', tc: '星期日', sc: '星期日' },
  scheduleMondayShort: { en: 'Mondays', tc: '一', sc: '一' },
  scheduleTuesdayShort: { en: 'Tuesdays', tc: '二', sc: '二' },
  scheduleWednesdayShort: { en: 'Wednesdays', tc: '三', sc: '三' },
  scheduleThursdayShort: { en: 'Thursdays', tc: '四', sc: '四' },
  scheduleFridayShort: { en: 'Fridays', tc: '五', sc: '五' },
  scheduleSaturdayShort: { en: 'Saturdays', tc: '六', sc: '六' },
  scheduleSundayShort: { en: 'Sundays', tc: '日', sc: '日' },
  scheduleHoliday: { en: 'Holidays', tc: '假日', sc: '假日' },
  scheduleSundayHoliday: {
    en: 'Sundays & holidays',
    tc: '星期日及假日',
    sc: '星期日及假日',
  },
  scheduleEveryDay: { en: 'Every day', tc: '每日', sc: '每日' },
  scheduleWeekend: { en: 'Weekend', tc: '週末', sc: '周末' },
  scheduleDayRange: { en: '{start} to {end}', tc: '{start}至{end}', sc: '{start}至{end}' },
  scheduleDaySeparator: { en: ', ', tc: '、', sc: '、' },
}

const mtr: Record<string, TranslationEntry> = {
  title: { en: 'MTR', tc: '港鐵', sc: '港铁' },
  lines: { en: 'Lines', tc: '路線', sc: '路线' },
  stations: { en: 'Stations', tc: '車站', sc: '车站' },
  nextTrain: { en: 'Next Train', tc: '下班車', sc: '下班车' },
  selectStation: {
    en: 'Select a station to view trains.',
    tc: '選擇車站以查看班次',
    sc: '选择车站以查看班次',
  },
  serviceMessage: { en: 'Service message', tc: '服務信息', sc: '服务信息' },
  viewDetails: { en: 'View details', tc: '查看詳情', sc: '查看详情' },
  up: { en: 'UP', tc: '上行', sc: '上行' },
  down: { en: 'DOWN', tc: '下行', sc: '下行' },
  noSchedule: {
    en: 'No schedule available.',
    tc: '暫無班次信息。',
    sc: '暂无班次信息。',
  },
  viaRacecourse: { en: ' · Via Racecourse', tc: ' · 經馬場', sc: ' · 经马场' },
  viewDetailsHint: {
    en: 'View details (opens in new tab)',
    tc: '查看詳情（在新分頁開啟）',
    sc: '查看详情（在新分页开启）',
  },
}

const lrt: Record<string, TranslationEntry> = {
  title: { en: 'Light Rail', tc: '輕鐵', sc: '轻铁' },
  stations: { en: 'Stations', tc: '車站', sc: '车站' },
  systemTime: { en: 'System time', tc: '系統時間', sc: '系统时间' },
  selectStation: {
    en: 'Select a station to view trains.',
    tc: '選擇車站以查看班次',
    sc: '选择车站以查看班次',
  },
  routes: { en: 'routes', tc: '條路線', sc: '条路线' },
  emptyPlatform: {
    en: 'No platform data right now.',
    tc: '暫時沒有月台資訊。',
    sc: '暂时没有月台信息。',
  },
  loadingTrains: {
    en: 'Loading trains…',
    tc: '載入班次中…',
    sc: '载入班次中…',
  },
  platform: { en: 'Platform {id}', tc: '{id}號月台', sc: '{id}号月台' },
  noScheduledTrains: {
    en: 'No scheduled trains',
    tc: '暫時沒有預定班次',
    sc: '暂时没有预定班次',
  },
  trainOrder1: { en: '1st', tc: '第1班', sc: '第1班' },
  trainOrder2: { en: '2nd', tc: '第2班', sc: '第2班' },
  trainOrder3: { en: '3rd', tc: '第3班', sc: '第3班' },
  trainOrderN: { en: '{seq}th', tc: '第{seq}班', sc: '第{seq}班' },
  stopped: { en: 'Stopped', tc: '暫停服務', sc: '暂停服务' },
  trainCars: { en: '{count}-car', tc: '{count}卡', sc: '{count}卡' },
  arrivingLabel: { en: 'Arriving', tc: '到達', sc: '到达' },
  departingLabel: { en: 'Departing', tc: '離開', sc: '离开' },
}

const views: Record<string, TranslationEntry> = {
  noViews: { en: 'No views yet.', tc: '尚未建立看板。', sc: '尚未创建看板。' },
  noViewsHint: {
    en: 'Create a view to collect the route-stop combos you check often.',
    tc: '建立看板，集中查看你常查的路線與車站組合。',
    sc: '创建看板，集中查看你常查的路线与车站组合。',
  },
  newViewPlaceholder: { en: 'New view name', tc: '新看板名稱', sc: '新看板名称' },
  createView: { en: 'Create view', tc: '建立看板', sc: '创建看板' },
  viewName: { en: 'View name', tc: '看板名稱', sc: '看板名称' },
  renameView: { en: 'Rename view', tc: '更改看板名稱', sc: '重命名看板' },
  deleteView: { en: 'Delete view', tc: '刪除看板', sc: '删除看板' },
  rename: { en: 'Rename', tc: '重新命名', sc: '重命名' },
  delete: { en: 'Delete', tc: '刪除', sc: '删除' },
  saveName: { en: 'Save', tc: '儲存', sc: '保存' },
  allViews: { en: 'All views', tc: '全部看板', sc: '全部看板' },
  combos: { en: 'Route-stop combos', tc: '路線與車站組合', sc: '路线与车站组合' },
  combosCount: { en: '{count} combos', tc: '{count} 個組合', sc: '{count} 个组合' },
  stopsCount: { en: '{count} stops', tc: '{count} 個車站', sc: '{count} 个车站' },
  noCombos: {
    en: 'No route-stop combos yet.',
    tc: '尚未加入任何路線與車站組合。',
    sc: '尚未添加任何路线与车站组合。',
  },
  noCombosHint: {
    en: 'Pick a stop and optional route filter in Stops, then add it to this view.',
    tc: '在「車站」分頁選擇車站及路線，再加入此看板。',
    sc: '在“车站”页选择车站及路线，再加入此看板。',
  },
  addToView: { en: 'Add to view', tc: '加入看板', sc: '加入看板' },
  addToViewTitle: { en: 'Add to view', tc: '加入看板', sc: '加入看板' },
  addToViewHint: {
    en: 'Choose a view for the current stop and route filter.',
    tc: '選擇要加入目前車站及路線的看板。',
    sc: '选择要加入当前车站及路线的看板。',
  },
  addedTo: { en: 'Added to {view}', tc: '已加入「{view}」', sc: '已加入“{view}”' },
  alreadyInView: { en: 'Already in {view}', tc: '「{view}」已有此組合', sc: '“{view}”已有此组合' },
  openInStops: { en: 'Open in Stops', tc: '在「車站」分頁開啟', sc: '在“车站”页打开' },
  removeCombo: { en: 'Remove combo', tc: '移除組合', sc: '移除组合' },
  soonestFirst: { en: 'Soonest first', tc: '按最快到站排序', sc: '按最快到站排序' },
  viewTip: {
    en: 'Boards auto-refresh while you wait.',
    tc: '看板會在等候時自動更新。',
    sc: '看板会在等待时自动更新。',
  },
  createFirstView: { en: 'Create a view', tc: '建立新看板', sc: '创建新看板' },
  noRouteFilter: { en: 'All routes', tc: '所有路線', sc: '所有路线' },
  cannotAddQuery: {
    en: 'Pick a stop to add it to a view.',
    tc: '請先選擇車站，再加入看板。',
    sc: '请先选择车站，再加入看板。',
  },
  customizeView: { en: 'Customize view', tc: '自訂看板', sc: '自定义看板' },
  displayMode: { en: 'Display mode', tc: '顯示方式', sc: '显示方式' },
  groupedByStop: { en: 'Grouped by stop', tc: '按車站分組', sc: '按车站分组' },
  allEtas: { en: 'All ETAs', tc: '所有到站時間', sc: '所有到站时间' },
  stopOrder: { en: 'Stop order', tc: '車站順序', sc: '车站顺序' },
  stopOrderCustomHint: {
    en: 'Drag stops in the list below to change their order.',
    tc: '拖曳下方列表的車站以調整順序。',
    sc: '拖动下方列表的车站以调整顺序。',
  },
  dragStop: { en: 'Drag to reorder', tc: '拖曳以重新排序', sc: '拖动以重新排序' },
  reorderHint: {
    en: 'Press Arrow Up or Arrow Down to move this stop.',
    tc: '按向上或向下方向鍵移動此車站。',
    sc: '按向上或向下方向键移动此车站。',
  },
  partialLoadFailed: {
    en: 'Some stops could not load ETAs.',
    tc: '部分車站未能載入到站時間。',
    sc: '部分车站未能加载到站时间。',
  },
  done: { en: 'Done', tc: '完成', sc: '完成' },
}

const settings: Record<string, TranslationEntry> = {
  subheading: {
    en: 'Make the app work the way you ride.',
    tc: '按你的乘車習慣調整應用程式。',
    sc: '按你的乘车习惯调整应用程序。',
  },
  themeLightDesc: { en: 'Always light', tc: '永遠使用淺色', sc: '永远使用浅色' },
  themeDarkDesc: { en: 'Always dark', tc: '永遠使用深色', sc: '永远使用深色' },
  themeSystemDesc: { en: 'Follow the device', tc: '跟隨系統', sc: '跟随系统' },
  languageNote: {
    en: 'MTR and Light Rail support English and Traditional Chinese only.',
    tc: '港鐵及輕鐵只支援英文及繁體中文。',
    sc: '港铁及轻铁只支持英文及繁体中文。',
  },
  refreshDesc: {
    en: 'How often results update while you wait. Off pauses background updates.',
    tc: '等候時結果自動更新的頻率。關閉則暫停背景更新。',
    sc: '等候时结果自动更新的频率。关闭则暂停后台更新。',
  },
  routeInfoTitle: { en: 'Route information', tc: '路線資料', sc: '路线资料' },
  routeInfoDesc: {
    en: 'Choose which operator’s route details to show for jointly operated routes.',
    tc: '選擇聯合營運路線顯示哪間營辦商的路線資料。',
    sc: '选择联合营运路线显示哪间营办商的路线资料。',
  },
  routeInfoKmb: { en: 'Prefer KMB', tc: '優先九巴', sc: '优先九巴' },
  routeInfoCtb: { en: 'Prefer Citybus', tc: '優先城巴', sc: '优先城巴' },
  stopOrderTitle: { en: 'Stop order', tc: '車站排序', sc: '车站排序' },
  stopOrderDesc: {
    en: 'Show stops served by the selected company first in the stop list.',
    tc: '在車站列表中優先顯示所選公司服務的車站。',
    sc: '在车站列表中优先显示所选公司服务的车站。',
  },
  stopOrderAll: { en: 'No preference', tc: '不設優先', sc: '不设优先' },
  nearbyDesc: {
    en: 'Default search distance for the Nearby tab.',
    tc: '「附近」分頁的預設搜尋距離。',
    sc: '“附近”分页的默认搜索距离。',
  },
  savedData: { en: 'Views data', tc: '看板資料', sc: '看板数据' },
  viewsCount: { en: '{count} views', tc: '{count} 個看板', sc: '{count} 个看板' },
  exportImportDesc: {
    en: 'Back up your views to a file, or restore from one. Importing replaces the current views.',
    tc: '將看板備份到檔案，或從檔案還原。匯入會取代現有看板。',
    sc: '将看板备份到文件，或从文件还原。导入会取代现有看板。',
  },
  exportFavorites: { en: 'Export', tc: '匯出', sc: '导出' },
  importFavorites: { en: 'Import', tc: '匯入', sc: '导入' },
  clearViews: { en: 'Clear all views', tc: '清除所有看板', sc: '清除所有看板' },
  tapAgainToConfirm: { en: 'Tap again to confirm', tc: '再按一次以確認', sc: '再按一次以确认' },
  importFailed: { en: 'Could not read that file.', tc: '無法讀取該檔案。', sc: '无法读取该文件。' },
  imported: { en: '{count} views ready', tc: '已匯入 {count} 個看板', sc: '已导入 {count} 个看板' },
  importedPartial: {
    en: '{kept} of {total} imported, {skipped} skipped',
    tc: '已匯入 {total} 項中的 {kept} 項，略過 {skipped} 項',
    sc: '已导入 {total} 项中的 {kept} 项，略过 {skipped} 项',
  },
  actionFailed: { en: 'Something went wrong.', tc: '操作失敗。', sc: '操作失败。' },
  storage: { en: 'Storage', tc: '儲存空間', sc: '储存空间' },
  clearCache: { en: 'Clear cached timetables', tc: '清除已快取的時間表', sc: '清除已缓存的时间表' },
  clearCacheDesc: {
    en: 'Deletes downloaded stop and schedule data. It reloads next time you visit.',
    tc: '刪除已下載的車站及時間表資料，下次使用時會重新載入。',
    sc: '删除已下载的车站及时间表资料，下次使用时会重新载入。',
  },
  cacheCleared: { en: 'Cache cleared.', tc: '快取已清除。', sc: '缓存已清除。' },
  resetSettings: { en: 'Reset all settings', tc: '重設所有設定', sc: '重置所有设定' },
  resetSettingsDesc: {
    en: 'Restores appearance, language, refresh, radius and timetable defaults. Views stay.',
    tc: '還原外觀、語言、自動更新、搜尋半徑及時間表預設值，看板不受影響。',
    sc: '还原外观、语言、自动更新、搜索半径及时间表默认值，看板不受影响。',
  },
  settingsReset: {
    en: 'Settings reset to defaults.',
    tc: '設定已還原為預設值。',
    sc: '设定已还原为默认值。',
  },
  timetableTitle: { en: 'Timetable detail', tc: '時間表詳細程度', sc: '时间表详细程度' },
  timetableDesc: {
    en: 'How many frequency rows timetables show. Full detail lists every GTFS window; least merges each continuous service block with its shortest to longest frequency while keeping breaks.',
    tc: '時間表顯示多少班次頻率列。最詳細會列出每個 GTFS 時段；最簡會合併每段連續服務為最短至最長班次，並保留服務中斷。',
    sc: '时间表显示多少班次频率行。最详细会列出每个 GTFS 时段；最简会合并每段连续服务为最短至最长班次，并保留服务中断。',
  },
  timetableLevel: { en: 'Level {n} of 5', tc: '第 {n} 級（共 5 級）', sc: '第 {n} 级（共 5 级）' },
  timetableLeast: { en: 'Least', tc: '最簡', sc: '最简' },
  timetableMost: { en: 'Most detailed', tc: '最詳細', sc: '最详细' },
  about: { en: 'About', tc: '關於', sc: '关于' },
  dataSources: { en: 'Data sources', tc: '資料來源', sc: '资料来源' },
  dataSourcesNote: {
    en: 'Stop and schedule data comes from the operators’ open data feeds and is cached on your device.',
    tc: '車站及時間表資料來自各營辦商的開放數據，並快取於你的裝置上。',
    sc: '车站及时间表资料来自各营办商的开放数据，并缓存于你的设备上。',
  },
  version: { en: 'Version', tc: '版本', sc: '版本' },
}

const errors: Record<string, TranslationEntry> = {
  noResults: { en: 'No results.', tc: '無結果。', sc: '无结果。' },
  updateFailedGeneric: { en: 'Update failed', tc: '更新失敗', sc: '更新失败' },
}

export const translations = {
  common,
  kmb,
  mtr,
  lrt,
  views,
  settings,
  errors,
}

export const LANG_LABELS: Record<UiLanguage, string> = {
  en: 'EN',
  tc: '繁',
  sc: '简',
}

// ============================================================================
// Translation hook
// ============================================================================

export function useTranslations(lang: UiLanguage) {
  const t = React.useCallback(
    (key: string): string => {
      const parts = key.split('.')
      const category = parts[0]
      const entryKey = parts.slice(1).join('.')

      const categoryMap = (translations as Record<string, Record<string, TranslationEntry>>)[
        category
      ]
      if (!categoryMap) return key

      const entry = categoryMap[entryKey]
      if (!entry) return key

      return entry[lang] ?? entry.tc
    },
    [lang]
  )

  const tWithParams = React.useCallback(
    (key: string, params: Record<string, string | number>): string => {
      let result = t(key)
      for (const [paramKey, paramValue] of Object.entries(params)) {
        result = result.replace(`{${paramKey}}`, String(paramValue))
      }
      return result
    },
    [t]
  )

  return { t, tWithParams }
}
