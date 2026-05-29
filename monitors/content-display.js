//图片/文本/视频/空白区检查
const path = require('path');
const { getBrowser } = require('../utils/browser');
const config = require('../config');

async function checkContentDisplay(pageInfo, deviceType = 'pc') {
  const { name, url } = pageInfo;
  const viewport = config.viewports[deviceType];
  const result = {
    page_name: name,
    page_url: url,
    check_type: 'content_display',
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

    // 向下滚动触发懒加载内容（图片、视频等）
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

    // --- 1. 检查图片 ---
    const images = await page.locator('img').all();
    const visibleImages = [];
    for (const img of images) {
      const visible = await img.isVisible().catch(() => false);
      if (!visible) continue;
      visibleImages.push(img);
      const naturalWidth = await img.evaluate(el => el.naturalWidth).catch(() => 0);
      const src = await img.getAttribute('src').catch(() => '');
      if (naturalWidth === 0 && src && !src.startsWith('data:')) {
        issues.push(`图片加载失败: ${src.substring(0, 80)}`);
      }
    }

    if (visibleImages.length === 0) {
      issues.push('页面上没有可见图片');
    }

    // --- 2. 检查视频 ---
    const videos = await page.locator('video, iframe[src*="youtube"], iframe[src*="vimeo"]').all();
    for (const video of videos) {
      const visible = await video.isVisible().catch(() => false);
      if (!visible) continue;
      const tagName = await video.evaluate(el => el.tagName).catch(() => '');
      if (tagName === 'IFRAME') {
        const src = await video.getAttribute('src').catch(() => '');
        if (!src) issues.push('视频 iframe 缺少播放源地址');
      }
    }

    // --- 3. 检查关键文本元素 ---
    const textSelectors = ['h1', 'h2', 'h3', 'p', '.section-title', '[class*="title"]'];
    let hasVisibleText = false;
    for (const sel of textSelectors) {
      const els = await page.locator(sel).all();
      for (const el of els) {
        const visible = await el.isVisible().catch(() => false);
        if (!visible) continue;
        const text = await el.textContent().catch(() => '');
        if (text && text.trim().length > 0) {
          hasVisibleText = true;
          break;
        }
      }
      if (hasVisibleText) break;
    }
    if (!hasVisibleText) {
      issues.push('页面缺少可见文本内容');
    }

    // --- 4. 检查是否有大块空白区域 ---
    const emptyAreas = await page.evaluate(() => {
      const issues = [];
      const containers = document.querySelectorAll('div, section, main, article');
      for (const el of containers) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 200 && rect.height > 200 && rect.top < window.innerHeight) {
          const style = getComputedStyle(el);
          if (style.backgroundColor === 'rgba(0, 0, 0, 0)' || style.backgroundColor === 'transparent') {
            const children = el.querySelectorAll('img, video, h1, h2, h3, p, span, button, a');
            let hasContent = false;
            for (const child of children) {
              if (child.getBoundingClientRect().width > 0 && child.getBoundingClientRect().height > 0) {
                hasContent = true;
                break;
              }
            }
            if (!hasContent) {
              issues.push(`疑似空白区域: ${el.className || el.tagName} (${Math.round(rect.width)}x${Math.round(rect.height)})`);
            }
          }
        }
      }
      return issues;
    });
    issues.push(...emptyAreas.slice(0, 3));

    // --- 汇总结果 ---
    if (issues.length > 0) {
      result.status = 'warning';
      result.error_message = issues.join('; ');
    }

    result.details = JSON.stringify({
      imageCount: visibleImages.length,
      videoCount: videos.length,
      issues,
    });

    const screenshotFile = `${name.replace(/[^a-zA-Z0-9]/g, '_')}_content_${deviceType}_${Date.now()}.png`;
    const screenshotPath = path.join(config.screenshotDir, screenshotFile);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    result.screenshot_path = screenshotFile;

  } catch (err) {
    result.status = 'fail';
    result.error_message = `内容检查失败: ${err.message}`;
  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
  }

  return result;
}

module.exports = { checkContentDisplay };
