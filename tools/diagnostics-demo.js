import examples from './examples.json' with { type: 'json' }
import { methods, fields, options, schema, queries, rowLimit } from '../server/catalog.js'

// 只随演示打包。切换选项时展示预先生成的示例，不在浏览器执行 SQL 或网络请求。
export function diagnosticSamples() {
  const { users, usage, subscriptions, stats } = examples
  const account = users[0].steamId
  const games = stats.games.map(({ appid, name }, i) => ({ id: i + 1, appid, name }))
  const samples = {
    'ISteamUser.GetPlayerSummaries': [
      {
        steamid: account,
        personaname: '午后打盹的猫',
        personastate: 1,
        communityvisibilitystate: 3,
        gameid: '730',
        gameextrainfo: 'Counter-Strike 2'
      }
    ],
    'ISteamUser.GetFriendList': users
      .slice(1, 5)
      .map((row) => ({ steamid: row.steamId, relationship: 'friend' })),
    'ISteamUser.GetUserGroupList': [{ gid: '103582791429500001' }],
    'ISteamUser.GetPlayerBans': [{ SteamId: account, CommunityBanned: false, VACBanned: false }],
    'ISteamWebAPIUtil.GetServerInfo': {
      servertime: 1798588800,
      servertimestring: 'Wed Dec 30 00:00:00 2026'
    },
    'community.miniprofile': {
      persona_name: '午后打盹的猫',
      level: 34,
      in_game: { name: 'Counter-Strike 2' }
    },
    'IStoreQueryService.SearchSuggestions': {
      store_items: [
        { appid: 400, name: 'Portal' },
        { appid: 620, name: 'Portal 2' }
      ]
    },
    'IPlayerService.GetOwnedGames': games.map(({ appid, name }) => ({ appid, name, playtime_forever: 360 })),
    'ISteamUserStats.GetNumberOfCurrentPlayers': 863240,
    'IPlayerService.GetSteamLevel': 34,
    'store.appdetails': { steam_appid: 730, name: 'Counter-Strike 2', is_free: true }
  }
  const rows = {
    user: users,
    push: subscriptions,
    familyInventoryPush: examples['subscriptions?type=family'],
    priceChangePush: examples['subscriptions?type=price'],
    game: games,
    userInventory: users.slice(0, 10).map((u) => ({ steamId: u.steamId, appids: '[730,570,400,620]' })),
    userStats: stats.users.map((u, i) => ({
      ...u,
      id: i + 1,
      playTotal: u.times,
      playTime: u.duration,
      onlineTime: u.online
    })),
    gameStats: games.map((g, i) => ({ ...g, steamId: account, playTotal: i + 1, playTime: 600 })),
    apiUsage: usage.rows.map((row) => ({ day: usage.dates[0], endpoint: row.name, count: row.values[0] }))
  }
  const presets = {
    check: { columns: ['version', 'connected'], rows: [['3.51.0', 1]] },
    counts: {
      columns: ['tableName', 'total'],
      rows: Object.keys(schema).map((key) => [key, rows[key]?.length || 0])
    }
  }
  for (const [table, columns] of Object.entries(schema)) {
    presets[table] = {
      columns,
      rows: (rows[table] || [])
        .slice(0, 20)
        .map((row) => columns.map((col) => row[col] ?? (col === 'updatedAt' ? row.createdAt : null) ?? null))
    }
  }
  return {
    fields,
    methods,
    options,
    database: { custom: false, queries, schema, rowLimit },
    samples,
    presets
  }
}
