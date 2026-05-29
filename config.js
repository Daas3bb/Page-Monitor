// ============================================================
// 品牌官网重点页面监控配置
// ============================================================

const BASE_URL_MUZATARAILING = 'https://muzatarailing.com';
const BASE_URL_MUZATA = 'https://muzata.com';
const BASE_URL_TEST = 'http://localhost:3457';

module.exports = {
  // Express 服务端口
  port: 3456,

  // 数据目录
  dataDir: __dirname + '/data',

  // 截图保存目录
  screenshotDir: __dirname + '/data/screenshots',

  // 页面加载速度阈值 (ms)
  loadTimeThreshold: 3000,

  // ============================================================
  // 监控页面列表（编号从 01 开始）
  // ============================================================
  pages: [
    // ---- Shopify 站点 (muzatarailing.com) ----
    {
      id: '01',
      name: 'MUZATA Railing Home',
      url: `${BASE_URL_MUZATARAILING}/`,
      platform: 'shopify',
      cta: {
        expectedHref: '/pages/request-free-estimate',
        buttonTexts: ['Get a Free Quote', 'Get FREE Design', 'Get My FREE Design'],
      },
      checks: { pageLoad: true, contentDisplay: true, cta: true, formDisplay: false, formSubmit: false },
    },
    {
      id: '02',
      name: 'Request Free Estimate (表单页)',
      url: `${BASE_URL_MUZATARAILING}/pages/request-free-estimate`,
      platform: 'shopify',
      cta: null,
      isFormPage: true,
      formFields: [
        { selector: 'input[name="contact[name]"]', label: 'Name', required: true },
        { selector: 'input[name="contact[email]"]', label: 'Email', required: true },
        { selector: 'input[name="contact[phone]"]', label: 'Phone' },
        { selector: 'textarea[name="contact[body]"]', label: 'Message' },
      ],
      submitSelector: 'button[type="submit"]',
      checks: { pageLoad: true, contentDisplay: false, cta: false, formDisplay: true, formSubmit: true },
    },
    {
      id: '03',
      name: 'Customized Cable Railing Systems',
      url: `${BASE_URL_MUZATARAILING}/pages/muzata-customized-cable-railing-systems-1021`,
      platform: 'shopify',
      cta: {
        expectedHref: '/pages/request-free-estimate',
        buttonTexts: ['Get a Free Quote', 'Get FREE Design'],
      },
      checks: { pageLoad: true, contentDisplay: true, cta: true, formDisplay: false, formSubmit: false },
    },
    {
      id: '04',
      name: 'Cable Stair Railing Collection',
      url: `${BASE_URL_MUZATARAILING}/collections/cable-stair-railing`,
      platform: 'shopify',
      cta: {
        expectedHref: '/pages/request-free-estimate',
        buttonTexts: ['Get a Free Quote', 'Get FREE Design', 'Browse DIY Kits'],
      },
      checks: { pageLoad: true, contentDisplay: true, cta: true, formDisplay: false, formSubmit: false },
    },
    {
      id: '05',
      name: 'Cable Deck Railing Collection',
      url: `${BASE_URL_MUZATARAILING}/collections/cable-deck-railing`,
      platform: 'shopify',
      cta: {
        expectedHref: '/pages/request-free-estimate',
        buttonTexts: ['Get a Free Quote', 'Get FREE Design', 'Browse DIY Kits'],
      },
      checks: { pageLoad: true, contentDisplay: true, cta: true, formDisplay: false, formSubmit: false },
    },

    // ---- WordPress 站点 (muzata.com) ----
    {
      id: '06',
      name: 'MUZATA Main Site',
      url: `${BASE_URL_MUZATA}/`,
      platform: 'wordpress',
      cta: {
        expectedHref: null,
        buttonTexts: ['Get a Quote', 'Contact', 'Shop Now', 'Learn More'],
      },
      checks: { pageLoad: true, contentDisplay: true, cta: true, formDisplay: false, formSubmit: false },
    },
    {
      id: '07',
      name: 'MUZATA Floating Stairs',
      url: `${BASE_URL_MUZATA}/muzata_floating_stairs/`,
      platform: 'wordpress',
      cta: {
        expectedHref: null,
        buttonTexts: ['Get a Quote', 'Contact', 'Learn More'],
      },
      checks: { pageLoad: true, contentDisplay: true, cta: true, formDisplay: false, formSubmit: false },
    },
    {
      id: '08',
      name: 'Floating Stairs',
      url: `${BASE_URL_MUZATA}/floating-stairs/`,
      platform: 'wordpress',
      cta: {
        expectedHref: null,
        buttonTexts: ['Get a Quote', 'Contact', 'Learn More'],
      },
      checks: { pageLoad: true, contentDisplay: true, cta: true, formDisplay: false, formSubmit: false },
    },
    {
      id: '09',
      name: 'Cable Railing (muzata.com)',
      url: `${BASE_URL_MUZATA}/cable-railing/`,
      platform: 'wordpress',
      cta: {
        expectedHref: null,
        buttonTexts: ['Get a Quote', 'Contact', 'Learn More'],
      },
      checks: { pageLoad: true, contentDisplay: true, cta: true, formDisplay: false, formSubmit: false },
    },

    // ---- 检查器测试页面 (localhost:3456) ----
    {
      id: 'T1',
      name: '[TEST] Page Load',
      url: `${BASE_URL_TEST}/test-page-load.html`,
      platform: 'test',
      cta: null,
      checks: { pageLoad: true, contentDisplay: false, cta: false, formDisplay: false, formSubmit: false },
    },
    {
      id: 'T2',
      name: '[TEST] Content Display',
      url: `${BASE_URL_TEST}/test-content.html`,
      platform: 'test',
      cta: null,
      checks: { pageLoad: true, contentDisplay: true, cta: false, formDisplay: false, formSubmit: false },
    },
    {
      id: 'T3',
      name: '[TEST] CTA Check',
      url: `${BASE_URL_TEST}/test-cta.html`,
      platform: 'test',
      cta: {
        expectedHref: '/request-free-estimate',
        buttonTexts: ['Get a Free Quote', 'Test CTA', 'Click Here'],
      },
      checks: { pageLoad: true, contentDisplay: false, cta: true, formDisplay: false, formSubmit: false },
    },
    {
      id: 'T4',
      name: '[TEST] Form Display',
      url: `${BASE_URL_TEST}/test-form-display.html`,
      platform: 'test',
      cta: null,
      isFormPage: true,
      formFields: [
        { selector: 'input[name="contact[name]"]', label: 'Name', required: true },
        { selector: 'input[name="contact[email]"]', label: 'Email', required: true },
        { selector: 'input[name="contact[phone]"]', label: 'Phone' },
        { selector: 'textarea[name="contact[body]"]', label: 'Message' },
      ],
      submitSelector: 'button[type="submit"]',
      checks: { pageLoad: true, contentDisplay: false, cta: false, formDisplay: true, formSubmit: false },
    },
    {
      id: 'T5',
      name: '[TEST] Form Submit',
      url: `${BASE_URL_TEST}/test-form-submit.html`,
      platform: 'test',
      cta: null,
      isFormPage: true,
      formFields: [
        { selector: 'input[name="contact[name]"]', label: 'Name', required: true },
        { selector: 'input[name="contact[email]"]', label: 'Email', required: true },
        { selector: 'input[name="contact[phone]"]', label: 'Phone' },
        { selector: 'textarea[name="contact[body]"]', label: 'Message' },
      ],
      submitSelector: 'button[type="submit"]',
      checks: { pageLoad: true, contentDisplay: false, cta: false, formDisplay: false, formSubmit: true },
    },
  ],

  // ============================================================
  // 测试页面（仅用于功能测试，点击"测试单页"按钮触发）
  // ============================================================
  testPage: {
    id: 'TEST',
    name: '【测试页-栏杆表单页】',
    url: `${BASE_URL_MUZATARAILING}/`,
    platform: 'shopify',
    cta: {
      expectedHref: '/pages/request-free-estimate',
      buttonTexts: ['Get a Free Quote', 'Get FREE Design'],
    },
    checks: { pageLoad: true, contentDisplay: false, cta: false, formDisplay: false, formSubmit: false },
  },

  // ============================================================
  // 表单提交测试数据（仅用于测试，不产生真实业务）
  // ============================================================
  formTestData: {
    'contact[name]': 'test',
    'contact[email]': 'test@example.com',
    'contact[phone]': '1234567890',
    'contact[body]': 'This is an automated test submission. Please ignore.',
  },

  // ============================================================
  // PC / Mobile viewport 配置
  // ============================================================
  viewports: {
    pc: { width: 1920, height: 1080, label: 'pc' },
    mobile: { width: 375, height: 812, label: 'mobile' },
  },
};
