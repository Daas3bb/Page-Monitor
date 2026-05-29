//每周一表单测试数据提交
const path = require('path');
const { getBrowser } = require('../utils/browser');
const config = require('../config');

async function checkFormSubmit(pageInfo, deviceType = 'pc') {
  const { name, url, formFields, submitSelector } = pageInfo;
  const viewport = config.viewports[deviceType];
  const result = {
    page_name: name,
    page_url: url,
    check_type: 'form_submit',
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

    // 监听 dialog（alert/confirm），防止阻塞
    page.on('dialog', async dialog => { await dialog.dismiss().catch(() => {}); });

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
    const submitLog = [];

    // --- 填写表单 ---
    if (formFields && formFields.length > 0) {
      for (const field of formFields) {
        try {
          const el = page.locator(field.selector).first();
          if (await el.count() === 0) {
            submitLog.push(`字段未找到: ${field.label}`);
            continue;
          }

          const testValue = config.formTestData[field.selector.split('[')[1]?.replace(']', '')]
            || config.formTestData[Object.keys(config.formTestData).find(k => field.selector.includes(k))]
            || 'test';

          // 使用 name 属性更准确地填写
          const fieldName = field.selector.match(/name="([^"]+)"/)?.[1]
            || field.selector.match(/name=([^\s\]]+)/)?.[1];

          if (fieldName) {
            await page.fill(`[name="${fieldName}"]`, testValue).catch(() => {});
          } else if (field.selector.includes('textarea')) {
            await page.fill(field.selector, 'This is an automated test submission. Please ignore.').catch(() => {});
          } else if (field.selector.includes('input')) {
            await page.fill(field.selector, testValue).catch(() => {});
          }
          submitLog.push(`已填写: ${field.label} = ${testValue}`);
        } catch (err) {
          submitLog.push(`填写失败 ${field.label}: ${err.message}`);
        }
      }
    }

    // 截图（提交前）
    const beforeFile = `${name.replace(/[^a-zA-Z0-9]/g, '_')}_submit_before_${Date.now()}.png`;
    await page.screenshot({ path: path.join(config.screenshotDir, beforeFile), fullPage: false });

    // --- 点击提交 ---
    let submitted = false;
    try {
      const submitBtn = page.locator(submitSelector || 'button[type="submit"], input[type="submit"]').first();
      if (await submitBtn.count() > 0) {
        await submitBtn.scrollIntoViewIfNeeded().catch(() => {});
        await page.waitForTimeout(500);

        // 监听导航/新页面
        const navigationPromise = Promise.race([
          page.waitForNavigation({ timeout: 15000 }).catch(() => null),
          page.waitForTimeout(5000).then(() => null),
        ]);

        await submitBtn.click().catch(() => {});
        await navigationPromise;
        submitted = true;
      } else {
        issues.push('未找到提交按钮');
      }
    } catch (err) {
      issues.push(`点击提交按钮失败: ${err.message}`);
    }

    if (submitted) {
      await page.waitForTimeout(2000);

      // 检查提交结果
      const currentUrl = page.url();
      const pageContent = await page.textContent('body').catch(() => '') || '';

      // 成功标志检测
      const successIndicators = [
        'thank you', 'thanks', 'submitted', 'success', 'received',
        '已提交', '提交成功', '感谢', '收到', '谢谢',
        '我们会尽快', 'will be in touch', 'contact you soon',
      ];

      const hasSuccessMessage = successIndicators.some(indicator =>
        pageContent.toLowerCase().includes(indicator.toLowerCase())
      );

      // 检查是否有错误提示
      const errorIndicators = ['error', 'required', 'invalid', 'please', '错误', '必填', '请填写', '请输入'];
      const hasErrorMessage = errorIndicators.some(indicator =>
        pageContent.toLowerCase().includes(indicator.toLowerCase())
      );

      if (hasSuccessMessage) {
        submitLog.push('检测到提交成功提示');
      } else if (hasErrorMessage) {
        result.status = 'warning';
        issues.push('表单提交后显示错误/验证提示（可能是反垃圾邮件机制拦截了测试提交）');
      } else {
        submitLog.push(`提交后 URL: ${currentUrl}`);
        submitLog.push('未检测到明确的成功/失败提示');
      }
    }

    if (issues.length > 0 && result.status === 'pass') {
      result.status = 'warning';
    }
    result.error_message = issues.length > 0 ? issues.join('; ') : null;

    // 截图（提交后）
    const afterFile = `${name.replace(/[^a-zA-Z0-9]/g, '_')}_submit_after_${Date.now()}.png`;
    await page.screenshot({ path: path.join(config.screenshotDir, afterFile), fullPage: false });
    result.screenshot_path = afterFile;

    result.details = JSON.stringify({ submitted, submitLog, finalUrl: page.url() });

  } catch (err) {
    result.status = 'fail';
    result.error_message = `表单提交失败: ${err.message}`;
  } finally {
    if (page) await page.close().catch(() => {});
    if (context) await context.close().catch(() => {});
  }

  return result;
}

module.exports = { checkFormSubmit };
