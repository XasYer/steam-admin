// 后台和静态演示共用参数说明。只有在这里逐项登记的公开查询才会交给主插件。
const year = new Date().getUTCFullYear()
const account = {
  label: 'SteamID 或好友码',
  value: '{steamid}',
  hint: '可用 {steamid} 代入后台主人的默认绑定'
}
const app = { label: 'AppID', value: '730' }
const list = '多个值用逗号或空格分隔，最多 100 项'
const size = { label: '返回数量', type: 'number', min: 1, max: 100, value: 20 }
export const fields = {
  steamid: account,
  steamids: { ...account, hint: list + '，支持 {steamid}' },
  friendCode: account,
  appid: app,
  appids: { label: 'AppID 列表', value: '730, 570', hint: list },
  tagids: { label: '标签 ID 列表', value: '19, 21', hint: list },
  badgeid: { label: '徽章 ID', value: '1' },
  playerLevel: { label: '玩家等级', type: 'number', min: 0, max: 100000, value: 10 },
  maxAchievements: { ...size, label: '最多成就数', value: 8 },
  count: size,
  pageSize: size,
  limit: { ...size, value: 10, max: 50 },
  keyword: { label: '搜索词', value: 'Portal', hint: '游戏名称，最多 80 个字符' },
  countryCode: { label: '地区代码', value: '', hint: '可留空，默认沿用插件配置，例如 CN' },
  recent: { label: '按最近发布排序', type: 'boolean', value: false },
  includeSchema: { label: '附带成就定义', type: 'boolean', value: false },
  options: { label: '商店详情字段', type: 'options', value: ['include_assets'] },
  year: { label: '回顾年份', type: 'number', min: 2003, max: year, value: year - 1 },
  rtimeYear: { label: '榜单年份', type: 'number', min: 2003, max: year, value: year - 1 },
  rtimeMonth: { label: '榜单月份', type: 'month', value: year - 1 + '-12' },
  startDate: { label: '起始日期', type: 'date', value: '', hint: '留空查询最新一周' },
  clanAccountid: { label: '社群账号 ID', value: '' },
  announcementGid: { label: '公告 GID', value: '' }
}
export const options = {
  include_assets: '图片',
  include_release: '发行信息',
  include_reviews: '评测',
  include_basic_info: '基本信息',
  include_platforms: '平台',
  include_categories: '分类'
}

export const methods = []
function group(service, items) {
  for (const [key, title, ...params] of items) {
    methods.push({ id: service + '.' + key, title, params })
  }
}
group('ISteamUser', [
  ['GetPlayerSummaries', '玩家状态', 'steamids'],
  ['GetFriendList', '好友列表', 'steamid'],
  ['GetUserGroupList', '玩家群组', 'steamid'],
  ['GetPlayerBans', '封禁记录', 'steamids']
])
group('ISteamWebAPIUtil', [['GetServerInfo', '服务器时间']])
group('community', [['miniprofile', '迷你资料', 'friendCode']])
group('IStoreQueryService', [
  ['SearchSuggestions', '搜索游戏', 'keyword', 'limit', 'countryCode'],
  ['Query', '实时热销排行']
])
group('IStoreBrowseService', [
  ['GetItems', '批量商店详情', 'appids', 'options', 'countryCode'],
  ['GetStoreCategories', '商店分类']
])
group('store', [
  ['appdetails', '游戏详情', 'appid'],
  ['search', '商店搜索建议', 'keyword'],
  ['featuredcategories', '特惠分类'],
  ['featured', '精选游戏'],
  ['appreviews', '商店评测', 'appid', 'count', 'recent'],
  ['ajaxgetpartnerevent', '游戏公告', 'clanAccountid', 'announcementGid']
])
group('ICommunityService', [['GetApps', '游戏社区资料', 'appids']])
group('IUserReviewsService', [
  ['GetAppReviews', '玩家评测', 'appid', 'count', 'recent'],
  ['GetFriendsRecommendedApp', '好友推荐']
])
group('IWishlistService', [
  ['GetWishlist', '愿望单', 'steamid'],
  ['GetWishlistItemCount', '愿望单数量', 'steamid'],
  ['GetWishlistSortedFiltered', '愿望单详情', 'steamid', 'pageSize', 'countryCode']
])
group('ISteamUserStats', [
  ['GetNumberOfCurrentPlayers', '游戏在线人数', 'appid'],
  ['GetSchemaForGame', '游戏成就定义', 'appid'],
  ['GetUserStatsForGame', '玩家游戏统计', 'appid', 'steamid'],
  ['GetGlobalAchievementPercentagesForApp', '全球成就解锁率', 'appid']
])
group('IPlayerService', [
  ['GetOwnedGames', '游戏库存', 'steamid'],
  ['GetRecentlyPlayedGames', '最近游玩', 'steamid'],
  ['GetSteamLevel', 'Steam 等级', 'steamid'],
  ['GetSteamLevelDistribution', '等级分布', 'playerLevel'],
  ['GetPlayerLinkDetails', '玩家资料链接', 'steamids'],
  ['GetGameAchievements', '游戏成就', 'appid', 'includeSchema'],
  ['GetUserAchievements', '个人成就', 'steamid', 'appid'],
  ['GetGlobalAchievementPercentages', '成就解锁率', 'appid'],
  ['GetTopAchievementsForGames', '稀有成就', 'steamid', 'appids', 'maxAchievements'],
  ['GetBadges', '徽章列表', 'steamid'],
  ['GetCommunityBadgeProgress', '社区徽章进度', 'steamid', 'badgeid'],
  ['GetFavoriteBadge', '展示徽章', 'steamid'],
  ['GetAnimatedAvatar', '动态头像', 'steamid'],
  ['GetAvatarFrame', '头像框', 'steamid'],
  ['GetProfileBackground', '资料背景', 'steamid'],
  ['GetMiniProfileBackground', '迷你资料背景', 'steamid'],
  ['GetProfileCustomization', '资料展柜', 'steamid'],
  ['GetProfileItemsEquipped', '已装备的资料物品', 'steamid'],
  ['GetPurchasedAndUpgradedProfileCustomizations', '展柜购买与升级', 'steamid'],
  ['GetPurchasedProfileCustomizations', '已购展柜', 'steamid'],
  ['GetSteamDeckKeyboardSkin', 'Steam Deck 键盘皮肤', 'steamid']
])
group('ISteamChartsService', [
  ['GetGamesByConcurrentPlayers', '实时热玩排行'],
  ['GetMostPlayedGames', '每日热玩排行'],
  ['GetMonthTopAppReleases', '月度新品', 'rtimeMonth'],
  ['GetYearTopAppReleases', '年度新品', 'rtimeYear']
])
group('IStoreTopSellersService', [
  ['GetWeeklyTopSellers', '每周热销排行', 'startDate'],
  ['GetCountryList', '榜单地区']
])
group('IStoreService', [
  ['GetLocalizedNameForTags', '标签名称', 'tagids'],
  ['GetMostPopularTags', '热门标签'],
  ['GetTagList', '商店标签']
])
group('ISaleFeatureService', [
  ['GetUserYearInReview', '年度回顾', 'steamid', 'year'],
  ['GetUserYearInReviewShareImage', '回顾分享图片', 'steamid', 'year'],
  ['GetUserYearAchievements', '年度成就', 'steamid', 'appids', 'year'],
  ['GetUserYearScreenshots', '年度截图', 'steamid', 'appids', 'year']
])

// 针对实际业务字段授权，避免旧数据库或其他扩展追加的凭据列随 SELECT * 暴露。
const dates = 'createdAt updatedAt'
const membership = 'id userId steamId botId groupId'
const tables = [
  ['user', '用户绑定', 'id userId steamId isBind ' + dates],
  ['push', '个人订阅', membership + ' play state inventory wishlist ' + dates],
  ['familyInventoryPush', '家庭库存订阅', membership + ' ' + dates],
  ['priceChangePush', '降价提醒', 'id appid botId groupId lastTime ' + dates],
  ['extensionPush', '扩展订阅', membership + ' channel ' + dates],
  ['game', '游戏资料', 'id appid name community header ' + dates],
  ['userInventory', '玩家库存', 'steamId appids ' + dates],
  ['userStats', '用户统计', membership + ' playTotal playTime onlineTotal onlineTime ' + dates],
  ['gameStats', '游戏统计', membership + ' appid name playTotal playTime ' + dates],
  ['apiUsage', 'API 用量', 'day endpoint count']
]
export const schema = Object.fromEntries(tables.map(([name, , columns]) => [name, columns.split(' ')]))
export function queriesFor(names = Object.keys(schema)) {
  const present = tables.filter(([name]) => names.includes(name))
  return [
    { id: 'check', title: '连接测试', sql: 'SELECT sqlite_version() AS version, 1 AS connected' },
    {
      id: 'counts',
      title: '各表记录数',
      sql: present
        .map(([name]) => "SELECT '" + name + "' AS tableName, COUNT(*) AS total FROM " + name)
        .join('\nUNION ALL\n')
    },
    ...present.map(([id, title]) => ({
      id,
      title,
      sql:
        'SELECT ' +
        schema[id].join(', ') +
        '\nFROM ' +
        id +
        '\nORDER BY ' +
        (id === 'apiUsage' ? 'day DESC, count' : id === 'userInventory' ? 'updatedAt' : 'id') +
        ' DESC\nLIMIT 20'
    }))
  ]
}
export const queries = queriesFor()
export const rowLimit = 100
