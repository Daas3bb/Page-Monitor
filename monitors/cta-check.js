//CTA可点击行，点击跳转测试，落地页正确性
const path = require('path');
const { getBrowser } = require('../utils/browser');
const config = require('../config');

async function checkCTA(pageInfo, deviceType = 'pc') {
  const { name, url, cta } = pageInfo;
  if (!cta) {
    return {
      page_name: name, page_url: url, check_type: 'cta', device_type: deviceType,
      status: 'pass', load_time_ms: 0, error_message: null,
      details: JSON.stringify({ skipped: true, reason: '非 CTA 页面，已跳过' }),
      screenshot_path: null,
    };
  }

  const viewport = config.viewports[deviceType];
  const result = {
    page_name: name,
    page_url: url,
    check_type: 'cta',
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
    const browser = await getBrowser();
    context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      userAgent: deviceType === 'mobile'
        ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'
        : undefined,
    });
    page = await context.newPage();

    const startTime = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    result.load_time_ms = Date.now() - startTime;

    // 向下滚动触发懒加载内容，确保页面底部 CTA 也被渲染
    await page.evaluate(async () => {
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
      const totalHeight = document.body.scrollHeight;
      const step = window.innerHeight * 0.7;
      for (let y = step; y < totalHeight; y += step) {
        window.scrollBy(0, step);
        await delay(400);
      }
      window.scrollTo(0, 0);
      await delay(300);
    });

    const issues = [];
    const checkedButtons = [];

    // 查找 CTA 按钮
    const allButtons = await page.locator('a, button, [role="button"]').all();

    for (const btn of allButtons) {
      const visible = await btn.isVisible().catch(() => false);
      if (!visible) continue;

      const tagName = await btn.evaluate(el => el.tagName).catch(() => '');
      const text = (await btn.textContent().catch(() => '') || '').trim();
      const href = (tagName === 'A' ? await btn.getAttribute('href').catch(() => null) : '') || '';

      // 匹配 CTA 关键词
      const isCTA = cta.buttonTexts.some(keyword =>
        text.toLowerCase().includes(keyword.toLowerCase())
      );

      if (!isCTA && !(href || '').includes('request-free-estimate') && !(href || '').includes('get-quote')) continue;

      const btnInfo = { text: text.substring(0, 60), href, tag: tagName };

      // 检查可点击性
      const isEnabled = await btn.isEnabled().catch(() => false);
      if (!isEnabled) {
        issues.push(`CTA 不可点击: "${text.substring(0, 40)}"`);
        btnInfo.clickable = false;
      } else {
        btnInfo.clickable = true;
      }

      // 检查落地页是否正确
      if (cta.expectedHref && href) {
        const matchesExpected = href.includes(cta.expectedHref.replace(/^\//, ''));
        if (!matchesExpected) {
          issues.push(`CTA 落地页不匹配: href="${href}" 期望包含 "${cta.expectedHref}"`);
          btnInfo.landingMatch = false;
        } else {
          btnInfo.landingMatch = true;
        }
      }

      checkedButtons.push(btnInfo);
    }

    if (checkedButtons.length === 0) {
      result.status = 'warning';
      issues.push('页面上未找到任何 CTA 按钮');
    }

    // --- 实际点击一个 CTA 测试跳转 ---
    if (cta.expectedHref && checkedButtons.some(b => b.clickable !== false)) {
      try {
        // 找到第一个匹配期望链接的可点击 CTA
        const ctaLink = await page.locator(`a[href*="${cta.expectedHref.replace(/^\//, '')}"]`).first();
        if (await ctaLink.count() > 0) {
          const [newPage] = await Promise.all([
            context.waitForEvent('page', { timeout: 10000 }).catch(() => null),
            ctaLink.click().catch(() => {}),
          ]);

          if (newPage) {
            await newPage.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
            const newUrl = newPage.url();
            if (!newUrl.includes(cta.expectedHref.replace(/^\//, ''))) {
              issues.push(`CTA 点击后跳转到意外页面: ${newUrl}`);
            }
            await newPage.close().catch(() => {});
          } else {
            // 可能是在当前页跳转
            await page.waitForTimeout(2000);
            const currentUrl = page.url();
            if (!currentUrl.includes(cta.expectedHref.replace(/^\//, '')) && currentUrl !== url) {
              issues.push(`CTA 点击后跳转到意外页面: ${currentUrl}`);
            }
          }
        }
      } catch (clickErr) {
        issues.push(`CTA 点击测试失败: ${clickErr.message}`);
      }
    }

    if (issues.length > 0) {
      result.status = result.status === 'pass' ? 'warning' : result.status;
      if (issues.some(i => i.includes('不可点击') || i.includes('不匹配') || i.includes('意外'))) {
        result.status = 'fail';
      }
      result.error_message = issues.join('; ');
    }

    result.details = JSON.stringify({ checkedButtons, issues });

    const screenshotFile = `${name.replace(/[^a-zA-Z0-9]/g, '_')}_cta_${deviceType}_${Date.now()}.png`;
    const screenshotPath = path.join(config.screenshotDir, screenshotFile);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    result.screenshot_path = screenshotFile;

  } catch (err) {
    result.status = 'fail';
    result.error_message = `CTA 检查失败: ${err.message}`;
  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
  }

  return result;
}

module.exports = { checkCTA };
