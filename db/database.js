//SQLLite数据持久化
//检查结果-->存进 SQLite-->查询历史记录-->统计日报--->给 Dashboard 展示
//他做了：1、初始化数据库.2、创建表，插入数据，查询数据.3、历史统计.4、日报汇总
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

//实际数据库文件
const DB_PATH = path.join(__dirname, '..', 'data', 'monitor.db');

//SQLite 类库
let SQL = null;
//db真正的数据库实例
let db = null;

//数据库初始化入口
async function getDb() {
  //已经存在数据库，直接复用
  if (db) return db;
// 加载 SQLite 引擎
  SQL = await initSqlJs();

  //如果存在数据库文件，直接加载，否则创建空数据库
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }
//这是 SQLite 配置，关闭日志模式，提高性能。
  db.run('PRAGMA journal_mode = OFF');
  //初始化表
  initTables();
  return db;
}
//导出内存数据库，保存为本地数据库文件
function saveDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DB_PATH, buffer);
}

// 本地时间字符串 (YYYY-MM-DD HH:MM:SS)2026-05-13 12:30:00
function localTime() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function localDate() {
  return localTime().split(' ')[0];
}

/*
检查结果表结构设计：check_results
字段	                  含义
page_name             	页面名称
page_url	                  URL
check_type	              检查类型
device_type	              pc/mobile
status	                  pass/fail
load_time_ms	            加载时间
error_message	            错误信息
screenshot_path	          截图路径
created_at              	时间
 */
/*
每日统计汇总表  daily_summary
2026-05-13
总检查 120
失败 3
警告 5


*/
function initTables() {
  db.run(`
    CREATE TABLE IF NOT EXISTS check_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      page_name TEXT NOT NULL,
      page_url TEXT NOT NULL,
      check_type TEXT NOT NULL,
      device_type TEXT DEFAULT 'pc',
      status TEXT NOT NULL,
      load_time_ms INTEGER,
      error_message TEXT,
      details TEXT,
      screenshot_path TEXT,
      batch_id TEXT,
      created_at TEXT
    )
  `);

  // 兼容旧表：如果缺少 batch_id 列则添加
  try {
    db.run(`ALTER TABLE check_results ADD COLUMN batch_id TEXT`);
  } catch (e) { /* 列已存在则忽略 */ }

  db.run(`CREATE INDEX IF NOT EXISTS idx_results_page ON check_results(page_name, check_type)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_results_date ON check_results(created_at)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_results_batch ON check_results(batch_id)`);

  db.run(`
    CREATE TABLE IF NOT EXISTS daily_summary (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      total_checks INTEGER DEFAULT 0,
      passed INTEGER DEFAULT 0,
      failed INTEGER DEFAULT 0,
      warnings INTEGER DEFAULT 0,
      details TEXT
    )
  `);

  saveDb();
}

// ---- CRUD ----

async function insertResult(result) {
  await getDb();
  db.run(
    `INSERT INTO check_results (page_name, page_url, check_type, device_type, status, load_time_ms, error_message, details, screenshot_path, batch_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      result.page_name, result.page_url, result.check_type, result.device_type,
      result.status, result.load_time_ms || 0, result.error_message || '',
      result.details || '', result.screenshot_path || '',
      result.batch_id || '',
      localTime(),
    ]
  );
  saveDb();
}

//获取今天所有结果
async function getTodayResults(pageName) {
  await getDb();
  const today = localDate();

  const stmt = db.prepare(`SELECT * FROM check_results WHERE created_at >= ? || ' 00:00:00' ORDER BY created_at DESC`);
  stmt.bind([today]);

  const results = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    if (pageName && row.page_name !== pageName) continue;
    results.push(row);
  }
  stmt.free();
  return results;
}

//获取历史数据
async function getHistory(days = 7) {
  await getDb();
  // 计算 N 天前的本地日期
  const d = new Date(Date.now() - days * 86400000);
  const pad = n => String(n).padStart(2, '0');
  const since = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const stmt = db.prepare(`
    SELECT substr(created_at, 1, 10) as date, check_type, status, count(*) as count
    FROM check_results
    WHERE created_at >= ?
    GROUP BY substr(created_at, 1, 10), check_type, status
    ORDER BY date DESC
  `);
  stmt.bind([since]);

  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

//从 SQLite 数据库里查询“某一天的日报统计”。
async function getDailySummary(date) {
  await getDb();
  const targetDate = date || localDate();
  const stmt = db.prepare('SELECT * FROM daily_summary WHERE date = ?');
  stmt.bind([targetDate]);
  let result = null;
  if (stmt.step()) {
    result = stmt.getAsObject();
  }
  stmt.free();
  return result;
}

//“UPSERT（日汇总更新）函数”：如果当天的汇总已经存在，就更新它；如果不存在，就插入一条新的记录。`d
async function upsertDailySummary(summary) {
  await getDb();
  const existing = await getDailySummary(summary.date);
  if (existing) {
    db.run(
      `UPDATE daily_summary SET total_checks = ?, passed = ?, failed = ?, warnings = ?, details = ? WHERE date = ?`,
      [summary.total_checks, summary.passed, summary.failed, summary.warnings, summary.details || '', summary.date]
    );
  } else {
    db.run(
      `INSERT INTO daily_summary (date, total_checks, passed, failed, warnings, details) VALUES (?, ?, ?, ?, ?, ?)`,
      [summary.date, summary.total_checks, summary.passed, summary.failed, summary.warnings, summary.details || '']
    );
  }
  saveDb();
}

async function getLatestResults() {
  await getDb();
  // 获取最近 2 天的所有结果
  const d = new Date(Date.now() - 2 * 86400000);
  const pad = n => String(n).padStart(2, '0');
  const since = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const stmt = db.prepare(`
    SELECT * FROM check_results
    WHERE created_at >= ?
    ORDER BY created_at DESC
  `);
  stmt.bind([since]);

  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

// 获取分组结果：按页面 → 设备 → 批次 层级组织
async function getGroupedResults(days = 3) {
  await getDb();
  const d = new Date(Date.now() - days * 86400000);
  const pad = n => String(n).padStart(2, '0');
  const since = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const stmt = db.prepare(`
    SELECT * FROM check_results
    WHERE created_at >= ?
    ORDER BY created_at DESC
  `);
  stmt.bind([since]);

  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

module.exports = {
  getDb,
  insertResult,
  getGroupedResults,
  getTodayResults,
  getHistory,
  getDailySummary,
  upsertDailySummary,
  getLatestResults,
};
