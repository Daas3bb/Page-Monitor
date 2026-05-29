//playwright检查，用 Playwright 模拟真实浏览器打开页面，并记录页面是否正常加载、加载速度、状态码以及截图。
const path = require('path');
const { getBrowser } = require('../utils/browser');
const config = require('../config');

//打开浏览器，加载页面，截图
async function checkPageLoad(pageInfo, deviceType = 'pc') {
  const { name, url } = pageInfo;
  const viewport = config.viewports[deviceType];
  //检查结果对象
  const result = {
    page_name: name,
    page_url: url,
    check_type: 'page_load',
    device_type: deviceType,
    status: 'pass',
    load_time_ms: 0,
    error_message: null,
    details: null,
    screenshot_path: null,
  };

  let context = null;
  let page = null;

  try {
    //获取浏览器实例
    const browser = await getBrowser();
    //context浏览器上下文，创建浏览器环境
    //设置 userAgent，让网站认为是真实设备访问，避免被检测到是爬虫
    context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      userAgent: deviceType === 'mobile'
        ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'
        : undefined,
    });
    //真正的网页标签页
    page = await context.newPage();

    //记录开始时间
    const startTime = Date.now();
    //真正打开网站， waitUntil: 'networkidle',等页面“网络请求基本停止”才算加载完成
    //timeout: 30000最多等3ms
    const response = await page.goto(url, {
      waitUntil: 'load',
      timeout: 45000,
    });

    // 向下滚动页面，触发懒加载内容
    await page.evaluate(async () => {
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
      const totalHeight = document.body.scrollHeight;
      const step = window.innerHeight * 0.7;
      for (let y = step; y < totalHeight; y += step) {
        window.scrollBy(0, step);
        await delay(300);
      }
      window.scrollTo(0, 0);
      await delay(300);
    });

    //获取状态码和加载时间
    const statusCode = response ? response.status() : 0;
    const loadTime = Date.now() - startTime;

    result.load_time_ms = loadTime;

    //状态码判断
    if (statusCode < 200 || statusCode >= 400) {
      result.status = 'fail';
      result.error_message = `HTTP 状态码异常: ${statusCode}`;
    } else if (loadTime > config.loadTimeThreshold) {
      result.status = 'warning';
      result.error_message = `页面加载超时: ${loadTime}ms (阈值 ${config.loadTimeThreshold}ms)`;
    }
//保存详细数据
    result.details = JSON.stringify({
      statusCode,
      loadTimeMs: loadTime,
      threshold: config.loadTimeThreshold,
      viewport: `${viewport.width}x${viewport.height}`,
    });

    // 截图保存
    const screenshotFile = `${name.replace(/[^a-zA-Z0-9]/g, '_')}_${deviceType}_${Date.now()}.png`;
    const screenshotPath = path.join(config.screenshotDir, screenshotFile);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    result.screenshot_path = screenshotFile;

  } catch (err) {
    result.status = 'fail';
    result.error_message = `页面加载失败: ${err.message}`;
  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
  }

  return result;
}

module.exports = { checkPageLoad };
