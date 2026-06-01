# MUZATA Page Monitor

Shopify / WordPress 品牌官网重点页面自动化监控系统，每日定时排查页面可用性、加载速度、内容显示、CTA 功能和表单提交。

---

## 功能清单

| 检查项 | 说明 | 频率 |
|--------|------|------|
| 页面加载 | HTTP 状态码 + 加载时间 (<3s 为正常) | 每日 |
| 内容显示 | 图片加载、视频元素、文本内容、空白区域检测 | 每日 |
| CTA 检查 | 按钮可点击性、落地页 URL 正确性、点击跳转验证 | 每日 |
| 表单显示 | 表单字段完整性、图片和文本内容 | 每日 |
| 表单提交 | 自动填写测试数据并提交，检测成功提示 | 每周一 |

PC 端 (1440x900) 和移动端 (375x812) 分别独立检查，每次检查自动截图保存。

---

## 快速开始

```bash
# 1. 进入目录
cd monitor

# 2. 安装依赖（仅首次）
npm install

# 3. 安装浏览器（仅首次）
npx playwright install chromium

# 4. 启动
node server.js
```

浏览器打开 **http://localhost:3456** 查看 Dashboard。

---

## 项目结构

```
monitor/
├── server.js              # Express 服务入口 + REST API
├── scheduler.js           # node-cron 定时任务调度
├── config.js              # 监控页面、CTA、表单字段配置
├── package.json
├── Dockerfile             # 云服务器部署
│
├── monitors/              # 检查引擎
│   ├── page-load.js       # 页面加载检查
│   ├── content-display.js # PC/Mobile 内容显示检查
│   ├── cta-check.js       # CTA 可点击性 + 跳转验证
│   ├── form-display.js    # 表单页内容显示检查
│   └── form-submit.js     # 表单提交测试
│
├── db/
│   └── database.js        # SQLite 数据持久化
│
├── utils/
│   └── browser.js         # Playwright 浏览器实例管理
│
├── public/                # Dashboard 前端
│   ├── index.html
│   ├── style.css
│   └── app.js
│
└── data/                  # 运行时数据（自动生成）
    ├── monitor.db         # SQLite 数据库（检查记录）
    └── screenshots/       # 检查截图
```

---

## 使用说明

### 启动服务

```bash
node server.js
```

启动后自动执行一次初始检查，Dashboard 立即可看结果。

### 手动执行单次检查

```bash
npm run check
```

结果写入数据库后退出，适合临时排查用。

### Dashboard 操作

- **概览面板**：今日检查总数 / 通过 / 失败 / 警告
- **趋势图**：过去 7 天检查结果柱状图
- **立即检查**：手动触发一次全量检查
- **全量检查 (含表单)**：触发含表单提交测试的检查
- **点击卡片**：查看检查详情、错误信息和截图
- **筛选器**：按页面名称或状态过滤

#### 界面预览

![Dashboard 概览](data/screenshots/MUZATA_Railing_Home_pc_1780045085559.png)

![页面检查详情列表](data/screenshots/MUZATA_Railing_Home_content_pc_1780045099693.png)

### 定时任务

| 时间 | 任务 |
|------|------|
| 每天 9:00 | 全量检查（页面加载 + 内容显示 + CTA） |
| 每周一 9:30 | 表单提交测试 |

### 修改监控页面

编辑 [config.js](config.js) 中的 `pages` 数组，添加/修改/删除页面配置。

```js
{
  name: '页面名称',
  url: 'https://example.com/page',
  platform: 'shopify',          // shopify 或 wordpress
  cta: {
    expectedHref: '/pages/xxx', // 期望的 CTA 落地页
    buttonTexts: ['Get a Quote'], // CTA 按钮文本匹配
  },
  checks: {
    pageLoad: true,
    contentDisplay: true,
    cta: true,
    formDisplay: false,
    formSubmit: false,
  },
}
```

### 查看历史数据

- Dashboard 自动展示过去 7 天趋势
- 点击检查卡片查看详细 JSON 结果和截图
- 也可用 VS Code 插件 **SQLite Viewer** 直接打开 `data/monitor.db`

---

## 云服务器部署

项目支持 Docker 部署，参见 [Dockerfile](Dockerfile)。

```bash
docker build -t muzata-monitor .
docker run -d --name muzata-monitor --restart always \
  -p 3456:3456 \
  -v $(pwd)/data:/app/data \
  muzata-monitor
```

`--restart always` 确保服务器重启后自动恢复运行。

---

## 技术栈

- **Playwright** — 无头浏览器（Chromium），PC/Mobile 双端模拟
- **Express** — Web 服务 + REST API
- **sql.js** — 纯 JS SQLite，无需编译
- **node-cron** — 定时任务调度
- **Chart.js** — Dashboard 趋势图
