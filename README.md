# Steam Admin

[Steam Plugin](https://github.com/XasYer/steam-plugin) 的网页管理 DLC。面向机器人主人，沿用主插件的绑定校验、推送规则、配置和扩展管理。服务默认只监听本机，前端使用 Vue 3 与 Vite，不加载远程脚本。

[打开只读演示](https://xasyer.github.io/steam-admin/) · [后台简明手册](https://xasyer.github.io/steam-admin/guide/) · [安装与远程访问](https://xasyer.github.io/steam-plugin/guide/admin/)

演示使用模拟数据，无需登录。可以试用搜索、筛选、翻页和切换群组。页面不会连接机器人、保存设置或执行任务。请勿填写真实账号、登录码或密钥。

![使用模拟数据的运行概览](https://raw.githubusercontent.com/XasYer/steam-admin/dev/docs/overview.jpg)

## 快速安装

先确认主插件已提供 `ctx.db.migrate`、`ctx.services`、服务拦截和绑定事件接口，并已使用 Node 内置 SQLite。推荐 Node.js 24。部署前请备份数据库和配置。

### 通过指令安装

更新主插件并重启机器人后，用机器人主人账号发送以下指令。插件会从 [XasYer/steam-admin](https://github.com/XasYer/steam-admin) 下载到 `dlc/steam-admin/` 并自动加载。

```text
#steam安装DLC https://github.com/XasYer/steam-admin.git
```

默认安装 [main 分支](https://github.com/XasYer/steam-admin/tree/main)，其中包含编译好的 `dist/`、DLC 入口、设置和后端。运行只依赖 Node.js 和主插件，无需在机器人上运行 npm、安装 Vue 或启动额外的数据库服务。

已通过指令安装的旧版本可以直接发送 `#steam更新DLC steam-admin`。本地配置和运行数据由主插件保存。不要手动删除 Git 跟踪的源码，否则更新会因工作区有改动而停止。

### 手动放置

也可以在 Yunzai 根目录执行以下命令。已经通过指令安装时请跳过此步骤。

```bash
git clone --depth=1 https://github.com/XasYer/steam-admin.git ./plugins/steam-plugin/dlc/steam-admin
```

确认 `plugins/steam-plugin/dlc/steam-admin/` 直接包含 `index.js`、`server/` 和 `dist/index.html`。首次手动放入后，主人发送 `#steam加载DLC steam-admin` 或重启机器人。

| 用途 | 主人指令 |
| --- | --- |
| 查看状态 | `#steamDLC详情 steam-admin` |
| 获取一次性登录码 | 私聊 `#steam后台` 或 `#steam管理后台` |
| 强制退出所有网页会话 | 私聊 `#steam退出后台` |
| 更新 Git 安装的扩展 | `#steam更新DLC steam-admin` |
| 应用本地代码变更 | `#steam重载DLC steam-admin` |
| 关闭后台 | `#steam停用DLC steam-admin` |
| 再次启动 | `#steam启用DLC steam-admin` |

## 登录

1. 主人私聊机器人发送 `#steam后台`，获取后台地址和一次性登录码。**不要转发完整链接或登录码**。
2. 打开机器人回复的地址。默认在运行机器人的电脑上打开 `http://127.0.0.1:24816/`。远程访问建议使用下方的 SSH 隧道或 HTTPS 入口。
3. 在私聊提示的有效期内输入登录码，点击「进入后台」。默认 3 分钟有效，成功登录后立即失效。重新申请会作废上一个未使用的码。开启「后台拼接登录码」后，打开链接会自动填入登录码，仍需点击确认。若聊天软件截断了链接，可手动填写同一条消息中的登录码。
4. 页面底部的退出按钮只影响当前会话。怀疑有人取得登录码时，及时发送 `#steam退出后台`。

![一次性登录码入口](https://raw.githubusercontent.com/XasYer/steam-admin/dev/docs/login.jpg)

### 远程访问

服务器上的 `127.0.0.1` 仅指向服务器自身。在自己的电脑上执行以下命令，先替换连接账号和主机名。保持终端连接，然后访问本机 24816 端口。

```bash
ssh -N -L 24816:127.0.0.1:24816 user@your-server
```

隧道两端请使用相同的端口。若运行在容器中，转发端必须能访问**同一网络命名空间**内的回环地址。不要直接对外开放明文管理接口。

### 配置项

打开「插件设置 → DLC · 网页后台」，也可从「DLC 管理 → 网页后台 → 设置」进入。[预览这组设置](https://xasyer.github.io/steam-admin/#settings/dlc_steam-admin)

首次加载自动生成 `config/config/dlc_steam-admin.yaml`，升级时保留原值并补齐新字段。网页、锅巴、主人设置指令和 YAML 共用同一份配置。手动修改文件且关闭了文件监听时，需要重载扩展。

```yaml
enabled: true
ip: 127.0.0.1
port: 24816
publicOrigin: ""
appendLoginCode: false
loginCodeMinutes: 3
sessionMinutes: 30
sessionMaxHours: 8
maxSessions: 8
loginAttempts: 8
```

| 字段 | 作用 |
| --- | --- |
| `enabled` | DLC 总开关。后台不能自行停用，使用主人指令或本机配置控制 |
| `ip` | 本机 IPv4 或 IPv6 地址。默认 `127.0.0.1`，IPv6 本机可填 `"::1"`，不带方括号 |
| `port` | 监听端口，1024–65535 |
| `publicOrigin` | 私聊优先发送的 HTTPS 站点根地址，例如 `https://panel.example.com`。不带路径、用户名、密码、查询参数或片段 |
| `appendLoginCode` | 默认关闭。开启后私聊链接带有 `#code=…` 片段，登录页读取后立即清除地址栏中的片段。完整链接仍等同于一次性登录码 |
| `loginCodeMinutes` | 登录码有效期，1–15 分钟。修改这项或拼接开关会让未使用的码失效 |
| `sessionMinutes` | 会话空闲有效期，5–240 分钟 |
| `sessionMaxHours` | 单次登录最长有效期，1–24 小时。持续操作也不能超过上限 |
| `maxSessions` | 同时有效的会话数，1–32。超过上限时退出最早登录的会话 |
| `loginAttempts` | 所有访客共用的每分钟登录失败次数上限，1–20。达到上限后请稍等再试 |

主人可以私聊发送以下指令，按需分别设置。

```text
#steam设置后台监听IP 127.0.0.1
#steam设置后台端口 24816
#steam设置后台拼接登录码开启
#steam设置后台登录码时长 5
#steam设置后台拼接登录码关闭
```

**改地址前请确认可以联系机器人。** 更改 IP、端口或外部地址后，旧会话和登录码失效。重新私聊 `#steam后台` 获取入口。网页保存时如果端口已被占用，原设置保持不变。

仅需局域网访问时，优先填写机器人的具体内网 IP。填 `0.0.0.0` 会监听所有 IPv4 网卡，填 `"::"` 则监听全部 IPv6 网卡。此时未配外部地址的私聊链接使用本机回环地址，其他设备需要替换成服务器的实际 IP。请先限制防火墙允许的来源，不要将明文 HTTP 管理端口直接暴露到公网。

### HTTPS 反向代理

如使用 HTTPS，需提前配置可信的同机反向代理和独立域名。将 `publicOrigin` 设为实际域名，并让代理保留原始 Host 和 Origin。以下仅为已配置 HTTPS 的 Nginx 站点内转发片段。

```nginx
location / {
    proxy_pass http://127.0.0.1:24816;
    proxy_set_header Host $http_host;
    proxy_set_header Origin $http_origin;
    proxy_read_timeout 180s;
}
```

建议额外限制网络访问来源，不缓存页面和接口响应，不记录请求体、验证码、Cookie、CSRF 头或密钥。只设置 `publicOrigin` 不会自动配置域名、证书或代理。

## 管理能力

| 页面 | 主要操作 |
| --- | --- |
| 运行概览 | 查看用户数、订阅记录、群组数、今日请求量、近 24 小时曲线和进程信息 |
| 用户绑定 | 按用户 ID 或 SteamID 搜索，添加绑定、切换默认账号、验证后解绑。只显示授权状态 |
| 推送订阅 | 新增个人和降价提醒、开关各类推送、移除单条订阅、核对并清理退群记录 |
| 定时任务 | 检查主插件的四项推送任务，手动触发已启用的检查 |
| 群组统计 | 选择群号，查看热门游戏与活跃用户的累计时长、次数 |
| API 用量 | 查看今日与昨日请求量、各接口占比和使用次数 |
| 插件设置 | 编辑内置选项、提示语和已注册 DLC 设置，支持枚举、范围、数组、对象、敏感项和恢复默认 |
| DLC 管理 | 查看依赖和运行统计，单独或批量检查更新，启停、更新、修复依赖、重载和卸载 |
| 服务管理 | 查看调用量、错误数、平均耗时与增强层，临时暂停或恢复允许调整的增强 |
| 调试工具 | 测试公开 Steam 接口，检查数据库连接，查询业务表和查看结果 |
| 操作记录 | 查看后台登录与管理操作的时间、操作者、操作对象和结果，按关键字或结果筛选 |

## DLC 管理

在「DLC 管理」中点卡片上的「检查更新」可核对一个扩展，点页头的「检查全部更新」可逐个对比。检查会读取独立 Git 仓库当前分支和 `origin` 同名分支的提交号，不安装依赖、不切换分支，也不会重载扩展。手动复制的目录没有可比较的仓库。

- 「已是最新」表示本地与远端提交相同。工作区还有未提交的文件时，会另外标记「有本地改动」。
- 「有更新」表示本地已有足够的历史判断落后数量。「远端有变化」表示两个提交不同，尚不能从本地历史判断能否快进。点击「更新」时会重新检查工作区和提交历史。
- 「本地领先」表示本地已包含远端的全部提交，无需更新。若双方都有独立提交，后台会显示「分支已分叉」并停止更新。存在未提交的改动或未跟踪文件时，请先在本机处理。

要更新后台本身，在「网页后台」卡片上点「更新」。有新版本时，后台会重载并撤销所有旧会话，浏览器会重新加载登录页。请私聊机器人发送 `#steam后台` 获取新登录码。无需更新时会保留当前会话。也可使用主人指令 `#steam更新DLC steam-admin`。

启用、停用、重载、更新、修复依赖和卸载会在按钮旁显示确认框。核对扩展名和影响后点击确认，无需输入目录名。按 Esc、点「取消」或点击框外都不会执行。

## 调试工具

主人登录后打开「系统管理 → 调试工具」。[API 测试演示](https://xasyer.github.io/steam-admin/#diagnostics)和[数据库测试演示](https://xasyer.github.io/steam-admin/#diagnostics/database)只显示模拟结果。

### API 测试

1. 用中文功能名或接口名搜索，例如「玩家状态」或 `GetPlayerSummaries`。也可以从「API 用量」进入。
2. 输入 SteamID 或好友码。`{steamid}` 代表申请此次登录码的主人的默认绑定。没有绑定时可直接填号码。列表参数用空格或逗号分隔，最多 100 项。
3. 点击「发送请求」查看主插件返回的结果和耗时。可复制 JSON 或清空结果。若只想测试网络连通性，可搜索「服务器时间」，无需填写玩家资料。

只开放明确列出的查询，不支持传入任意 URL、请求头、令牌或 Cookie。请求复用插件配置、代理和 API Key，会计入实际用量并共用限流额度。避免连续重试，遇到 HTTP 429 请稍后再试。

### 数据库测试

先用「连接测试」核对 SQLite 版本，再选「各表记录数」或具体业务表。业务表模板默认查询最近 20 条。展开「可用表与字段」核对当前版本支持的列。

支持 [SQLite 授权回调](https://nodejs.org/api/sqlite.html#databasesetauthorizercallback) 的 Node.js 可编辑一条只读 `SELECT` 或 `WITH` 查询。按 Ctrl + Enter 或点击「执行查询」。例如，按群统计已开启游玩推送的记录数。

```sql
SELECT groupId, COUNT(*) AS total
FROM push
WHERE play = 1
GROUP BY groupId
ORDER BY total DESC
```

- 每次通过独立进程只读打开主库，限时 3 秒，最多 100 行、32 列。旧版 Node.js 缺少授权回调时仅提供固定模板。
- 只允许公开的业务表、字段和常用函数。旧库可能含有额外的凭据列，遇到权限提示时请指定允许的列。缓存、登录表、DLC 私有表、写入和多条语句均不可用。
- 查询结果可分页查看或切换为 JSON。两种测试的大结果都会提示截断。操作记录保留测试类型、接口或模板名和成败，不保存输入参数、SQL 或返回内容。复制结果前请核对其中的个人信息。

## 操作注意事项

- 后台操作拥有机器人主人权限。请在可信设备和独立浏览器环境中使用。登录码与会话保存在进程内，重启、停用、重载时失效。会话 Cookie 使用 HttpOnly、SameSite=Strict，HTTPS 入口额外使用 Secure。写操作校验来源和 CSRF 令牌。
- **账号与隐私**。后台不会返回 Steam 登录令牌、Cookie、密钥或代理凭据。保存新 Key 时保留未移除的原有条目。其他扩展应准确声明敏感字段。原始日志留在本机。
- **解绑**。绑定沿用 `binding.before` 和 `binding.verify` 等事件，不会创建群订阅。解绑会连带清除有关授权、订阅与历史统计，需输入完整 SteamID 确认。
- **推送**。新增订阅使用发出登录码的机器人核对群成员。个人订阅要求目标用户已在群中。家庭订阅由用户本人在群里开启。手动检查可能向真实群聊发消息。
- **退群清理**。预览后需要输入群号。再次获取名单并检查待删记录，数据有变化则取消。只移除该群离开者的个人和家庭库存订阅。
- **扩展管理**。扩展与宿主拥有相同进程权限。更新或修复依赖前确认仓库可信。网页不提供通用命令行、数据库写入控制台或任意服务调用，后台自身只提供检查更新和更新，不能在网页中直接停用、卸载或单独重载。
- **数据留存**。操作记录保存最近 30 天内最多 500 条。小时统计仅在扩展启用期间采集，按分钟写入本扩展的 SQLite 表并滚动保留约一周。API 日总量来自主插件。停用和卸载扩展均不删除已有记录。

## 分支与开发

| 分支 | 用途 |
| --- | --- |
| [main](https://github.com/XasYer/steam-admin/tree/main) | 机器人安装与更新。由工作流发布，保留后端、设置、静态资源、说明与许可证 |
| [dev](https://github.com/XasYer/steam-admin/tree/dev) | 完整源码、构建工具、截图、模拟数据和 Pages 手册。开发和提交 PR 请选择这个分支 |

在 Yunzai 目录之外克隆开发分支，避免宿主的工作区安装前端开发依赖。建议使用 Node.js 24。

```bash
git clone --branch dev --single-branch https://github.com/XasYer/steam-admin.git steam-admin-dev
cd steam-admin-dev
npm ci --workspaces=false
npm run build
npm test
npm run preview
```

- `npm run dev` 在本机启动 Vue 开发服务器。
- `npm run preview` 在 `http://127.0.0.1:24817/` 启动只读演示，数据来自 `tools/examples.json`，不导入主插件。演示无需登录，也不接受写操作。仅用于本机开发。
- `npm run build` 构建前端并生成 `release/`，`npm test` 验证该目录中的正式入口资源和登录限制。测试手动安装时，将 `release/` 内的文件放入独立测试实例的 `dlc/steam-admin/`。只复制 `dist/` 无法提供登录和管理接口。
- [发布工作流](https://github.com/XasYer/steam-admin/blob/dev/.github/workflows/release.yml) 会检查发往 `dev` 的 PR。推送到 `dev` 后，构建和验证通过才会同步运行文件到 `main`，随后部署只读演示。运行文件没有变化时不生成空提交。请勿直接修改自动生成的 `main`。

### GitHub Pages 只读演示

运行以下命令可以在本机预览与 GitHub Pages 相同的静态站点。

```bash
npm run build:pages
npm run preview:pages
```

打开 [本地演示](http://127.0.0.1:4174/steam-admin/) 或 [后台简明手册](http://127.0.0.1:4174/steam-admin/guide/)。发布后，页面地址可直接分享，例如 [群组统计](https://xasyer.github.io/steam-admin/#stats) 和 [推送设置](https://xasyer.github.io/steam-admin/#settings/push)。如需更换部署路径，在构建和预览时将 `PAGES_BASE` 设为目标路径，例如 `/my-admin/` 或 `/`。

部署自己的副本时，请在 **Settings → Pages** 中选择 **GitHub Actions**，允许 `github-pages` 环境从 `dev` 部署，并允许发布任务向 `main` 写入提交。推送 `dev` 后可在 [Actions](https://github.com/XasYer/steam-admin/actions) 查看进度。

只读演示与正式后台共用 Vue 组件。构建时使用 `tools/examples.json` 中的模拟数据，工作流仅将 `pages-dist/` 上传到 Pages。演示不需要机器人、数据库、密钥或额外 API 服务。

**请始终使用虚构的示例数据。** 所有打包进演示的数据都可以被访问者读取。私有后台使用 `dist/`，不要将它与 `pages-dist/` 互相覆盖。

## 常见问题

**后台没有响应。** 先查 `#steamDLC详情 steam-admin`，检查主插件是否包含所需服务、端口是否已占用、生产产物是否完整。若启动失败导致扩展被停用，修复配置后再次启用。

**返回 403。** 核对地址、端口、HTTPS 域名、代理转发的 Host 和 Origin。重新打开官方入口并重新登录，不要关闭来源校验。

**保存时提示冲突。** 其他页面、机器人指令或文件监听已更改这组设置。刷新后重新核对改动。

**统计没有历史数据。** 首次启动不会凭空补齐以前的逐小时记录。新订阅的首次采样也可能只建立基线。

## 许可

项目使用 MIT 许可。前端依赖的许可证随构建产物保存在 `dist/assets/licenses.txt`。
