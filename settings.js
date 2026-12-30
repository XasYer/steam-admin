// 主插件使用这一份定义生成 YAML、设置指令和锅巴表单。演示只使用这里的默认值。
export const settings = {
  ip: {
    key: '后台监听IP',
    def: '127.0.0.1',
    desc: '默认仅本机。0.0.0.0 监听所有 IPv4 网卡，:: 监听所有 IPv6 网卡。请勿直接暴露到公网'
  },
  port: {
    key: '后台端口',
    def: 24816,
    min: 1024,
    max: 65535,
    integer: true,
    desc: '监听端口，范围 1024–65535。修改监听地址或端口后需重新登录'
  },
  publicOrigin: {
    key: '后台外部地址',
    def: '',
    desc: '可选，私聊优先发送此 HTTPS 反向代理根地址，不含路径。留空使用本机监听地址'
  },
  appendLoginCode: {
    key: '后台拼接登录码',
    def: false,
    desc: '在主人私聊链接末尾附加一次性登录码。打开链接自动填入，点击确认后登录。完整链接请勿转发'
  },
  loginCodeMinutes: {
    key: '后台登录码时长',
    def: 3,
    min: 1,
    max: 15,
    integer: true,
    desc: '一次性登录码有效分钟数，范围 1–15。重复申请会替换旧码'
  },
  sessionMinutes: {
    key: '后台会话时长',
    def: 30,
    min: 5,
    max: 240,
    integer: true,
    desc: '会话空闲有效分钟数，范围 5–240'
  },
  sessionMaxHours: {
    key: '后台最长会话时长',
    def: 8,
    min: 1,
    max: 24,
    integer: true,
    desc: '从登录开始计算的最长会话小时数，范围 1–24。持续操作也不会延长此上限'
  },
  maxSessions: {
    key: '后台会话上限',
    def: 8,
    min: 1,
    max: 32,
    integer: true,
    desc: '同时登录的会话数，范围 1–32。超出时退出最早登录的会话'
  },
  loginAttempts: {
    key: '后台登录尝试次数',
    def: 8,
    min: 1,
    max: 20,
    integer: true,
    desc: '后台每分钟允许的登录失败次数，范围 1–20。所有访问者共用'
  }
}
