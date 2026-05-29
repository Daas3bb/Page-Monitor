//表单字段完整性+内容显示检查
const path = require('path');
const { getBrowser } = require('../utils/browser');
const config = require('../config');

async function checkFormDisplay(pageInfo, deviceType = 'pc') {
  const { name, url, formFields } = pageInfo;
  const viewport = config.viewports[deviceType];
  const result = {
    page_name: name,
    page_url: url,
    check_type: 'form_display',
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

    // 向下滚动触发懒加载的表单元素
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

    // --- 1. 检查 form 元素 ---
    const formCount = await page.locator('form').count();
    if (formCount === 0) {
      result.status = 'fail';
      issues.push('页面没有找到 <form> 元素');
    }

    // --- 2. 检查各表单字段 ---
    const fieldsStatus = [];
    if (formFields && formFields.length > 0) {
      for (const field of formFields) {
        const el = page.locator(field.selector);
        const count = await el.count();
        const fieldStatus = { selector: field.selector, label: field.label, exists: count > 0, visible: false };

        if (count > 0) {
          fieldStatus.visible = await el.first().isVisible().catch(() => false);
          if (!fieldStatus.visible && field.required) {
            issues.push(`表单必填字段不可见: ${field.label} (${field.selector})`);
          }
        } else if (field.required) {
          issues.push(`表单缺少必填字段: ${field.label} (${field.selector})`);
        }

        fieldsStatus.push(fieldStatus);
      }
    } else {
      // 没有配置字段时，检测所有 input/textarea/select
      const inputCount = await page.locator('input:visible, textarea:visible, select:visible').count();
      if (inputCount === 0) {
        issues.push('表单中未找到可见的输入字段');
      }
    }

    // --- 3. 检查图片 ---
    const images = await page.locator('img').all();
    let visibleImageCount = 0;
    for (const img of images) {
      const visible = await img.isVisible().catch(() => false);
      if (visible) visibleImageCount++;
    }
    if (visibleImageCount === 0) {
      issues.push('表单页没有可见图片');
    }

    // --- 4. 检查文本内容 ---
    const texts = await page.locator('h1, h2, h3, p, label, .section-title').all();
    let hasText = false;
    for (const t of texts) {
      const visible = await t.isVisible().catch(() => false);
      if (!visible) continue;
      const content = await t.textContent().catch(() => '');
      if (content && content.trim().length > 0) {
        hasText = true;
        break;
      }
    }
    if (!hasText) {
      issues.push('表单页缺少可见文本内容');
    }

    if (issues.length > 0) {
      result.status = result.status === 'fail' ? 'fail' : 'warning';
      result.error_message = issues.join('; ');
    }

    result.details = JSON.stringify({
      formCount,
      fieldsStatus,
      visibleImageCount,
      issues,
    });

    const screenshotFile = `${name.replace(/[^a-zA-Z0-9]/g, '_')}_form_${deviceType}_${Date.now()}.png`;
    const screenshotPath = path.join(config.screenshotDir, screenshotFile);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    result.screenshot_path = screenshotFile;

  } catch (err) {
    result.status = 'fail';
    result.error_message = `表单检查失败: ${err.message}`;
  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
  }

  return result;
}

module.exports = { checkFormDisplay };
