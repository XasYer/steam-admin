import { App, Config, Version } from '../../components/index.js'
import { setting, task } from '../../models/index.js'
import { apiStats } from '../../models/apiStats.js'
import { redact } from '../../components/redact.js'
import { createTask } from '../../models/task/scheduler.js'
import * as manager from '../../components/dlc/index.js'
import { installTarget } from '../../components/dlc/git.js'
import { restore, hook } from '../../components/services/registry.js'
import { createPanel } from './server/http.js'
import { settings } from './settings.js'
import { createMonitor } from './server/monitor.js'
import { createController } from './server/controller.js'

let panel
let monitor
let saving = false

function validateCron(text) {
  if (!/^[^\r\n]{1,100}$/.test(text) || ![5, 6].includes(text.split(/\s+/).length)) return false
  const timer = createTask(
    '后台校验',
    () => text,
    async () => {}
  )
  try {
    timer.startTimer({}, true)
    return true
  } catch {
    return false
  } finally {
    timer.stopTimer()
  }
}

// 网页一次可改多个选项。先确认新地址可用，写入期间跳过逐字段回调，最后统一生效。
async function savePanel(changes, persist) {
  saving = true
  try {
    return await panel.configure(changes, persist)
  } finally {
    saving = false
  }
}

export default {
  name: '网页后台',
  version: '1.0.0',
  author: 'XasYer',
  repository: 'https://github.com/XasYer/steam-admin',
  description: '通过网页管理 Steam 插件、推送、账号和扩展',
  cfg: { apiKey: false, private: true, permission: 'master', steamPrefix: true, intercept: false },
  settings,
  commands: [
    {
      name: '后台',
      aliases: ['管理后台'],
      desc: '主人私聊获取一次性登录码',
      async run(e, { config }) {
        if (!e.isMaster || e.group_id || e.isGroup || !panel) return true
        if (!panel.matches(config)) return '后台配置正在更新，请稍后重新获取登录码'
        const { url, code, minutes, linked } = panel.issue(e.user_id, e.self_id)
        await App.reply(
          e,
          [
            'Steam 插件管理后台',
            url,
            '一次性登录码 ' + code,
            linked ? '链接会自动填入登录码，确认后登录。' : '打开地址后输入上方登录码。',
            minutes + ' 分钟内有效，链接和登录码请勿转发。',
            !config.publicOrigin && ['0.0.0.0', '::'].includes(config.ip)
              ? '当前显示本机地址。局域网访问请将回环地址替换为服务器的实际 IP。'
              : ''
          ]
            .filter(Boolean)
            .join('\n'),
          { at: false, recallMsg: minutes * 60, sensitive: true }
        )
        return true
      }
    },
    {
      name: '退出后台',
      desc: '使全部网页会话及未使用的登录码失效',
      async run(e) {
        if (!e.isMaster || e.group_id || e.isGroup) return true
        panel?.revoke()
        await monitor.audit(e.user_id, '撤销全部会话', '主人私聊', true)
        return '已退出全部网页会话，未使用的登录码也已失效'
      }
    }
  ],
  async enable(ctx) {
    monitor = await createMonitor(ctx)
    const request = createController(
      ctx,
      { Config, Version, setting, task, manager, installTarget, restore, hook, apiStats, validateCron, savePanel, redact },
      monitor
    )
    panel = createPanel({ ...ctx.config, request, audit: monitor.audit, log: ctx.logger.warn })
    await panel.start()
    ctx.logger.info('网页后台已就绪，请主人私聊发送 #steam后台')
  },
  async onConfigChange(ctx, previous) {
    if (saving) return
    try {
      await panel.configure(ctx.config)
    } catch (error) {
      // 外部编辑、设置指令或锅巴也可能指定不可用的 IP/端口，恢复到上次能工作的配置。
      ctx.logger.warn('网页后台配置未生效，已保留原先的监听。' + error.message)
      for (const key of Object.keys(settings)) {
        if (previous[key] !== ctx.config[key]) await Config.modify('dlc_' + ctx.id, key, previous[key])
      }
    }
  },
  async disable() {
    await panel?.close()
    await monitor?.flush()
    panel = monitor = undefined
  }
}
