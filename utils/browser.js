const { chromium } = require('playwright');

let browser = null;

async function getBrowser() {
  if (browser && browser.isConnected()) return browser;

  // 如果旧浏览器还在，先关闭
  if (browser) {
    try { await browser.close(); } catch (e) { /* ignore */ }
  }

  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  // 监听断开，自动置空
  browser.on('disconnected', () => {
    browser = null;
  });

  return browser;
}

async function closeBrowser() {
  if (browser) {
    try {
      await browser.close();
    } catch (e) {
      // 强制清理
    }
    browser = null;
  }
}

module.exports = { getBrowser, closeBrowser };
