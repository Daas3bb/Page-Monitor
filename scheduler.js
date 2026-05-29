//node-cron定时任务，检查逻辑,调度器
const cron = require('node-cron');
const config = require('./config');
const { insertResult, upsertDailySummary } = require('./db/database');
const { checkPageLoad } = require('./monitors/page-load');
const { checkContentDisplay } = require('./monitors/content-display');
const { checkCTA } = require('./monitors/cta-check');
const { checkFormDisplay } = require('./monitors/form-display');
const { checkFormSubmit } = require('./monitors/form-submit');
const { closeBrowser } = require('./utils/browser');

//任务锁，防止同时运行多个实例
let isRunning = false;
// 当前进度（供前端轮询显示）
let currentProgress = null;

// 生成批次编号
function makeBatchId() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

// ---- 核心执行函数 ----
// 单页面检查执行器：pageInfo:页面信息，checkTypes:要执行的检查类型列表，deviceTypes:要执行的设备类型列表
async function runChecksForPage(pageInfo, checkTypes, deviceTypes, batchId) {
  const results = [];

  const checkLabels = { pageLoad: '页面加载', contentDisplay: '内容显示', cta: 'CTA 检查', formDisplay: '表单显示', formSubmit: '表单提交' };
  const deviceLabels = { pc: 'PC端', mobile: '移动端' };

  for (const deviceType of deviceTypes) {
    for (const checkType of checkTypes) {
      currentProgress = { pageName: pageInfo.name, checkType: checkLabels[checkType] || checkType, deviceType: deviceLabels[deviceType] || deviceType };

      try {
        let result;
        switch (checkType) {
          case 'pageLoad':
            result = await checkPageLoad(pageInfo, deviceType);
            break;
          case 'contentDisplay':
            result = await checkContentDisplay(pageInfo, deviceType);
            break;
          case 'cta':
            result = await checkCTA(pageInfo, deviceType);
            break;
          case 'formDisplay':
            result = await checkFormDisplay(pageInfo, deviceType);
            break;
          case 'formSubmit':
            result = await checkFormSubmit(pageInfo, deviceType);
            break;
        }
        if (result) {
          result.batch_id = batchId;
          insertResult(result);
          results.push(result);
        }
      } catch (err) {
        console.error(`[ERROR] ${pageInfo.name} / ${checkType} / ${deviceType}:`, err.message);
      }
    }
  }

  return results;
}

async function runAllChecks(options = {}) {
  if (isRunning) {
    console.log('[Scheduler] 上一次检查仍在进行中，已跳过');
    return [];
  }

  isRunning = true;
  const batchId = makeBatchId();
  const allResults = [];
  console.log(`[Scheduler] === 开始全量检查 ${batchId} ===`);

  try {
    for (const pageInfo of config.pages) {
      const checkTypes = [];
      if (pageInfo.checks.pageLoad) checkTypes.push('pageLoad');
      if (pageInfo.checks.contentDisplay) checkTypes.push('contentDisplay');
      if (pageInfo.checks.cta) checkTypes.push('cta');
      if (pageInfo.checks.formDisplay) checkTypes.push('formDisplay');

      // 表单提交仅在明确触发时执行（周一自动 + 手动触发）
      if (options.includeFormSubmit && pageInfo.checks.formSubmit) {
        checkTypes.push('formSubmit');
      }

      if (checkTypes.length === 0) continue;

      const deviceTypes = options.deviceTypes || ['pc', 'mobile'];
      console.log(`[Scheduler] 检查: ${pageInfo.name} [${checkTypes.join(', ')}]`);
      const results = await runChecksForPage(pageInfo, checkTypes, deviceTypes, batchId);
      allResults.push(...results);
    }

    // 生成每日汇总
    const today = new Date().toISOString().split('T')[0];
    const passed = allResults.filter(r => r.status === 'pass').length;
    const failed = allResults.filter(r => r.status === 'fail').length;
    const warnings = allResults.filter(r => r.status === 'warning').length;

    upsertDailySummary({
      date: today,
      total_checks: allResults.length,
      passed,
      failed,
      warnings,
      details: JSON.stringify(allResults.map(r => ({
        page: r.page_name,
        type: r.check_type,
        device: r.device_type,
        status: r.status,
      }))),
    });

    console.log(`[Scheduler] === 检查完成: 通过 ${passed}, 失败 ${failed}, 警告 ${warnings} ===`);

  } catch (err) {
    console.error('[Scheduler] 检查过程出错:', err);
  } finally {
    isRunning = false;
    currentProgress = null;
    await closeBrowser();
  }

  return allResults;
}

// ---- 每日全量检查（不含表单提交）----
async function runDailyChecks() {
  return runAllChecks({ includeFormSubmit: false });
}

// ---- 周一表单提交检查 ----
async function runFormSubmitCheck() {
  const batchId = makeBatchId();
  console.log(`[Scheduler] === 开始表单提交检查 (周一) ${batchId} ===`);
  const results = [];

  try {
    for (const pageInfo of config.pages) {
      if (!pageInfo.checks.formSubmit) continue;
      currentProgress = { pageName: pageInfo.name, checkType: '表单提交', deviceType: 'PC端' };
      console.log(`[Scheduler] 表单提交测试: ${pageInfo.name}`);
      const result = await checkFormSubmit(pageInfo, 'pc');
      if (result) {
        result.batch_id = batchId;
        insertResult(result);
        results.push(result);
      }
    }
    console.log('[Scheduler] === 表单提交检查完成 ===');
  } catch (err) {
    console.error('[Scheduler] 表单检查出错:', err);
  } finally {
    currentProgress = null;
    await closeBrowser();
  }

  return results;
}

// ---- 测试单页检查 ----
async function runTestPage() {
  if (isRunning) {
    console.log('[Scheduler] 上一次检查仍在进行中，已跳过');
    return [];
  }

  isRunning = true;
  const batchId = makeBatchId();
  const testPage = config.testPage;
  const allResults = [];
  console.log(`[Scheduler] === 测试单页检查 ${batchId}: ${testPage.name} ===`);

  try {
    const checkTypes = [];
    if (testPage.checks.pageLoad) checkTypes.push('pageLoad');
    if (testPage.checks.contentDisplay) checkTypes.push('contentDisplay');
    if (testPage.checks.cta) checkTypes.push('cta');
    if (testPage.checks.formDisplay) checkTypes.push('formDisplay');
    if (testPage.checks.formSubmit) checkTypes.push('formSubmit');

    const checkLabels = { pageLoad: '页面加载', contentDisplay: '内容显示', cta: 'CTA 检查', formDisplay: '表单显示', formSubmit: '表单提交' };
    const deviceLabels = { pc: 'PC端', mobile: '移动端' };

    for (const deviceType of ['pc', 'mobile']) {
      for (const checkType of checkTypes) {
        currentProgress = { pageName: testPage.name, checkType: checkLabels[checkType] || checkType, deviceType: deviceLabels[deviceType] || deviceType };
        let result;
        switch (checkType) {
          case 'pageLoad': result = await checkPageLoad(testPage, deviceType); break;
          case 'contentDisplay': result = await checkContentDisplay(testPage, deviceType); break;
          case 'cta': result = await checkCTA(testPage, deviceType); break;
          case 'formDisplay': result = await checkFormDisplay(testPage, deviceType); break;
          case 'formSubmit': result = await checkFormSubmit(testPage, deviceType); break;
        }
        if (result) {
          result.batch_id = batchId;
          insertResult(result);
          allResults.push(result);
        }
      }
    }

    console.log(`[Scheduler] === 测试完成: ${allResults.filter(r => r.status === 'pass').length} 通过, ${allResults.filter(r => r.status === 'fail').length} 失败, ${allResults.filter(r => r.status === 'warning').length} 警告 ===`);
  } catch (err) {
    console.error('[Scheduler] 测试检查出错:', err);
  } finally {
    isRunning = false;
    currentProgress = null;
    await closeBrowser();
  }

  return allResults;
}

// ---- 启动定时任务 ----
function startScheduler() {
  // 每天早上 9:00 执行全量检查
  cron.schedule('0 9 * * *', async () => {
    console.log('[Cron] 触发每日全量检查');
    await runDailyChecks();
  });

  // 每周一早上 9:30 执行表单提交测试
  cron.schedule('30 9 * * 1', async () => {
    console.log('[Cron] 触发周一表单提交检查');
    await runFormSubmitCheck();
  });

  console.log('[Scheduler] 定时任务已启动');
  console.log('[Scheduler] - 每日全量检查: 每天 9:00');
  console.log('[Scheduler] - 表单提交测试: 每周一 9:30');
}

// ---- 单页面独立检查 ----
async function runSinglePage(pageId) {
  if (isRunning) {
    console.log('[Scheduler] 上一次检查仍在进行中，已跳过');
    return [];
  }

  const pageInfo = config.pages.find(p => p.id === pageId);
  if (!pageInfo) {
    console.error(`[Scheduler] 未找到页面: ${pageId}`);
    return [];
  }

  isRunning = true;
  const batchId = makeBatchId();
  const allResults = [];
  console.log(`[Scheduler] === 单页检查 ${batchId}: ${pageInfo.name} ===`);

  try {
    const checkTypes = [];
    if (pageInfo.checks.pageLoad) checkTypes.push('pageLoad');
    if (pageInfo.checks.contentDisplay) checkTypes.push('contentDisplay');
    if (pageInfo.checks.cta) checkTypes.push('cta');
    if (pageInfo.checks.formDisplay) checkTypes.push('formDisplay');
    if (pageInfo.checks.formSubmit) checkTypes.push('formSubmit');

    const results = await runChecksForPage(pageInfo, checkTypes, ['pc', 'mobile'], batchId);
    allResults.push(...results);

    console.log(`[Scheduler] === 单页检查完成: ${allResults.filter(r => r.status === 'pass').length} 通过, ${allResults.filter(r => r.status === 'fail').length} 失败 ===`);
  } catch (err) {
    console.error('[Scheduler] 单页检查出错:', err);
  } finally {
    isRunning = false;
    currentProgress = null;
    await closeBrowser();
  }

  return allResults;
}

// ---- 单检查器测试：指定页面 + 指定检查类型 + 指定设备 ----
async function runSingleCheck(pageId, checkType, deviceType) {
  if (isRunning) {
    console.log('[Scheduler] 上一次检查仍在进行中，已跳过');
    return [];
  }

  const pageInfo = config.pages.find(p => p.id === pageId);
  if (!pageInfo) {
    console.error(`[Scheduler] 未找到页面: ${pageId}`);
    return [];
  }

  isRunning = true;
  const batchId = makeBatchId();
  const checkLabels = { pageLoad: '页面加载', contentDisplay: '内容显示', cta: 'CTA 检查', formDisplay: '表单显示', formSubmit: '表单提交' };
  const deviceLabels = { pc: 'PC端', mobile: '移动端' };
  const allResults = [];

  console.log(`[Scheduler] === 单检查器测试 ${batchId}: ${pageInfo.name} / ${checkLabels[checkType] || checkType} / ${deviceLabels[deviceType] || deviceType} ===`);

  try {
    currentProgress = { pageName: pageInfo.name, checkType: checkLabels[checkType] || checkType, deviceType: deviceLabels[deviceType] || deviceType };
    const results = await runChecksForPage(pageInfo, [checkType], [deviceType], batchId);
    allResults.push(...results);

    console.log(`[Scheduler] === 单检查器完成: ${allResults.filter(r => r.status === 'pass').length} 通过, ${allResults.filter(r => r.status === 'fail').length} 失败 ===`);
  } catch (err) {
    console.error('[Scheduler] 单检查器测试出错:', err);
  } finally {
    isRunning = false;
    currentProgress = null;
    await closeBrowser();
  }

  return allResults;
}

function isCheckRunning() {
  return isRunning;
}

function getCurrentProgress() {
  return currentProgress;
}

module.exports = {
  startScheduler,
  runDailyChecks,
  runFormSubmitCheck,
  runAllChecks,
  runTestPage,
  runSinglePage,
  runSingleCheck,
  isCheckRunning,
  getCurrentProgress,
};
