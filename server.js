//Express服务+Rest API
const express = require('express');
const path = require('path');
const config = require('./config');
const { startScheduler, runAllChecks, runFormSubmitCheck, runTestPage, runSinglePage, runSingleCheck, isCheckRunning, getCurrentProgress } = require('./scheduler');
const {
  getDb, getGroupedResults, getTodayResults, getHistory, getDailySummary, getLatestResults,
} = require('./db/database');

const app = express();
app.use(express.json());

// ---- 静态文件 ----
app.use(express.static(path.join(__dirname, 'public')));
app.use('/screenshots', express.static(config.screenshotDir));

// ---- Helpers ----

function localDate() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// ---- API 路由 ----

// 获取当前状态概览
app.get('/api/status', async (_req, res) => {
  try {
    const today = localDate();
    const summary = await getDailySummary(today);
    const todayResults = await getTodayResults();

    res.json({
      date: today,
      running: isCheckRunning(),
      currentProgress: getCurrentProgress(),
      summary: summary || {
        total_checks: todayResults.length,
        passed: todayResults.filter(r => r.status === 'pass').length,
        failed: todayResults.filter(r => r.status === 'fail').length,
        warnings: todayResults.filter(r => r.status === 'warning').length,
      },
      lastCheck: todayResults.length > 0 ? todayResults[0].created_at : null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 获取今日检查结果 (可按页面筛选)
app.get('/api/results', async (req, res) => {
  try {
    const { page } = req.query;
    const results = await getTodayResults(page || null);
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 获取历史趋势
app.get('/api/results/history', async (_req, res) => {
  try {
    const days = parseInt(_req.query.days) || 7;
    const history = await getHistory(days);
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 获取所有最新结果
app.get('/api/results/latest', async (_req, res) => {
  try {
    const results = await getLatestResults();
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 手动触发全量检查
app.post('/api/run-check', async (req, res) => {
  if (isCheckRunning()) {
    return res.json({ success: false, message: '检查已在进行中，请稍后再试' });
  }

  res.json({ success: true, message: '检查已启动' });

  try {
    await runAllChecks({ includeFormSubmit: false });
  } catch (err) {
    console.error('[API] 手动全量检查失败:', err);
  }
});

// 手动触发表单提交检查
app.post('/api/run-check/form-submit', async (req, res) => {
  if (isCheckRunning()) {
    return res.json({ success: false, message: '检查已在进行中，请稍后再试' });
  }

  res.json({ success: true, message: '表单提交检查已启动' });

  try {
    await runFormSubmitCheck();
  } catch (err) {
    console.error('[API] 手动表单检查失败:', err);
  }
});

// 手动触发全量检查（含表单提交）
app.post('/api/run-check/full', async (req, res) => {
  if (isCheckRunning()) {
    return res.json({ success: false, message: '检查已在进行中，请稍后再试' });
  }

  res.json({ success: true, message: '全量检查（含表单）已启动' });

  try {
    await runAllChecks({ includeFormSubmit: true });
  } catch (err) {
    console.error('[API] 手动全量检查失败:', err);
  }
});

// 手动触发测试单页检查
app.post('/api/run-check/test', async (req, res) => {
  if (isCheckRunning()) {
    return res.json({ success: false, message: '检查已在进行中，请稍后再试' });
  }

  res.json({ success: true, message: '测试单页检查已启动' });

  try {
    await runTestPage();
  } catch (err) {
    console.error('[API] 测试单页检查失败:', err);
  }
});

// 获取页面配置列表（含编号）
app.get('/api/pages', (_req, res) => {
  try {
    const pages = config.pages.map(p => ({ id: p.id, name: p.name, url: p.url, platform: p.platform, checks: p.checks }));
    const testPage = { id: config.testPage.id, name: config.testPage.name, url: config.testPage.url, isTest: true };
    res.json({ pages, testPage });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 获取分组结果（按页面-设备-批次层级）
app.get('/api/results/grouped', async (_req, res) => {
  try {
    const results = await getGroupedResults(7);
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 手动触发单个页面检查
app.post('/api/run-check/page/:id', async (req, res) => {
  if (isCheckRunning()) {
    return res.json({ success: false, message: '检查已在进行中，请稍后再试' });
  }
  const pageId = req.params.id;
  res.json({ success: true, message: `页面 ${pageId} 检查已启动` });

  try {
    await runSinglePage(pageId);
  } catch (err) {
    console.error(`[API] 页面 ${pageId} 检查失败:`, err);
  }
});

// 手动触发单个检查器（指定页面 + 检查类型 + 设备）
app.post('/api/run-check/page/:id/:checkType/:deviceType', async (req, res) => {
  if (isCheckRunning()) {
    return res.json({ success: false, message: '检查已在进行中，请稍后再试' });
  }
  const { id, checkType, deviceType } = req.params;
  const validTypes = ['pageLoad', 'contentDisplay', 'cta', 'formDisplay', 'formSubmit'];
  const validDevices = ['pc', 'mobile'];

  if (!validTypes.includes(checkType)) {
    return res.status(400).json({ success: false, message: `无效的检查类型: ${checkType}` });
  }
  if (!validDevices.includes(deviceType)) {
    return res.status(400).json({ success: false, message: `无效的设备类型: ${deviceType}` });
  }

  res.json({ success: true, message: `单检查器 ${checkType}/${deviceType} 已启动` });

  try {
    await runSingleCheck(id, checkType, deviceType);
  } catch (err) {
    console.error(`[API] 单检查器 ${id}/${checkType}/${deviceType} 失败:`, err);
  }
});

// ---- 启动服务 ----
const PORT = config.port;

app.listen(PORT, async () => {
  // 确保数据库初始化
  await getDb();

  console.log(`[Server] MUZATA Page Monitor Dashboard`);
  console.log(`[Server] 访问: http://localhost:${PORT}`);
  console.log('');

  // 启动定时任务（不会自动运行，只注册 cron）
  startScheduler();
});
