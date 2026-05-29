// ============================================================
// MUZATA Page Monitor Dashboard
// ============================================================

let allResults = [];
let pageConfigs = [];
let trendChart = null;

// ---- Init ----
document.addEventListener('DOMContentLoaded', async () => {
  await loadPageConfig();
  await refreshAll();
  setInterval(refreshStatus, 30000);
  setInterval(refreshAll, 300000);
});

async function loadPageConfig() {
  try {
    const res = await fetch('/api/pages');
    const data = await res.json();
    pageConfigs = data.pages;

    // 填充下拉框
    const select = document.getElementById('pageSelect');
    if (select) {
      select.innerHTML = '<option value="">选择页面...</option>' +
        pageConfigs.map(p => `<option value="${escapeAttr(p.id)}">${escapeHtml(p.id)} - ${escapeHtml(p.name)}</option>`).join('');
    }
  } catch (err) { console.error('加载页面配置失败:', err); }
}

function onPageSelectChange() {
  const select = document.getElementById('pageSelect');
  const pageId = select?.value;
  const checkSelect = document.getElementById('checkTypeSelect');
  if (!checkSelect) return;

  // 所有选项及其对应的 config checks key
  const allOptions = [
    { value: 'pageLoad', label: '页面加载', key: 'pageLoad' },
    { value: 'contentDisplay', label: '内容显示', key: 'contentDisplay' },
    { value: 'cta', label: 'CTA 检查', key: 'cta' },
    { value: 'formDisplay', label: '表单显示', key: 'formDisplay' },
    { value: 'formSubmit', label: '表单提交', key: 'formSubmit' },
  ];

  if (!pageId) {
    // 未选页面：显示全部
    checkSelect.innerHTML = '<option value="">检查项...</option>' +
      allOptions.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
    return;
  }

  const page = pageConfigs.find(p => p.id === pageId);
  const checks = page?.checks || {};

  // 只显示 enabled 的检查项
  const enabled = allOptions.filter(o => checks[o.key]);
  checkSelect.innerHTML = '<option value="">检查项...</option>' +
    enabled.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
}

async function refreshAll() {
  await Promise.all([refreshStatus(), refreshResults()]);
}

// ---- Status ----
async function refreshStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    document.getElementById('totalChecks').textContent = data.summary.total_checks ?? 0;
    document.getElementById('passCount').textContent = data.summary.passed ?? 0;
    document.getElementById('failCount').textContent = data.summary.failed ?? 0;
    document.getElementById('warnCount').textContent = data.summary.warnings ?? 0;
    document.getElementById('lastCheckTime').textContent = data.lastCheck
      ? '最后检查: ' + new Date(data.lastCheck).toLocaleTimeString('zh-CN')
      : '暂无检查记录';

    const dot = document.getElementById('statusDot');
    const text = document.getElementById('statusText');
    const prog = document.getElementById('currentProgress');

    if (data.running) {
      dot.className = 'status-dot running';
      text.textContent = '检查中';
      if (data.currentProgress) {
        const p = data.currentProgress;
        prog.style.display = '';
        prog.textContent = `正在检查：${p.pageName} > ${p.deviceType} > ${p.checkType}`;
      } else {
        prog.style.display = 'none';
      }
    } else {
      dot.className = 'status-dot ok';
      text.textContent = '就绪';
      prog.style.display = 'none';
    }
  } catch (err) { console.error('获取状态失败:', err); }
}

// ---- Results ----
async function refreshResults() {
  try {
    const [groupedRes, historyRes] = await Promise.all([
      fetch('/api/results/grouped'),
      fetch('/api/results/history?days=7'),
    ]);
    allResults = await groupedRes.json();
    const historyData = await historyRes.json();
    renderTree();
    renderTrendChart(historyData);
  } catch (err) { console.error('获取结果失败:', err); }
}

// ---- Tree Rendering ----
function renderTree() {
  const container = document.getElementById('resultsTree');

  // 按页面分组
  const byPage = {};
  for (const r of allResults) {
    const key = r.page_name;
    if (!byPage[key]) byPage[key] = [];
    byPage[key].push(r);
  }

  const checkLabels = { page_load: '页面加载', content_display: '内容显示', cta: 'CTA 检查', form_display: '表单显示', form_submit: '表单提交' };
  const iconMap = { pass: '✓', fail: '✕', warning: '!' };

  if (pageConfigs.length === 0) {
    container.innerHTML = '<div class="empty-state">加载配置中...</div>';
    return;
  }

  container.innerHTML = pageConfigs.map(pc => {
    const pageName = pc.name;
    const pageId = pc.id;
    const pageUrl = pc.url || '';
    const results = byPage[pageName] || [];

    // 无结果时显示占位卡片
    if (results.length === 0) {
      return `
      <div class="page-group empty" data-page="${escapeHtml(pageName)}">
        <div class="page-group-header">
          <span class="page-id">${escapeHtml(pageId)}</span>
          <div class="page-title-block">
            <span class="page-title">${escapeHtml(pageName)}</span>
            <a class="page-url" href="${escapeAttr(pageUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${escapeHtml(pageUrl)}</a>
          </div>
          <span class="page-summary" style="font-size:12px;color:var(--text-secondary)">暂无数据</span>
          <button class="btn-run-page" onclick="event.stopPropagation();runPageCheck('${escapeHtml(pageId)}')" title="单独检查此页面">&#9654; 检查所有检验项</button>
        </div>
      </div>`;
    }

    // 按设备分组
    const byDevice = {};
    for (const r of results) {
      if (!byDevice[r.device_type]) byDevice[r.device_type] = [];
      byDevice[r.device_type].push(r);
    }

    // 汇总状态
    const allStatuses = results.map(r => r.status);
    const passCount = allStatuses.filter(s => s === 'pass').length;
    const failCount = allStatuses.filter(s => s === 'fail').length;
    const warnCount = allStatuses.filter(s => s === 'warning').length;

    return `
    <div class="page-group" data-page="${escapeHtml(pageName)}">
      <div class="page-group-header" onclick="toggleGroup(this)">
        <span class="page-id">${escapeHtml(pageId)}</span>
        <div class="page-title-block">
          <span class="page-title">${escapeHtml(pageName)}</span>
          <a class="page-url" href="${escapeAttr(pageUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${escapeHtml(pageUrl)}</a>
        </div>
        <span class="page-summary">
          ${passCount > 0 ? `<span class="summary-dot pass" title="通过 ${passCount}"></span>` : ''}
          ${warnCount > 0 ? `<span class="summary-dot warning" title="警告 ${warnCount}"></span>` : ''}
          ${failCount > 0 ? `<span class="summary-dot fail" title="失败 ${failCount}"></span>` : ''}
          <span style="font-size:12px;color:var(--text-secondary)">${passCount}/${results.length}</span>
        </span>
        <button class="btn-run-page" onclick="event.stopPropagation();runPageCheck('${escapeHtml(pageId)}')" title="单独检查此页面">&#9654; 检查所有检验项</button>
        <span class="collapse-icon open">▶</span>
      </div>
      <div class="page-group-body">
        ${['pc', 'mobile'].map(device => {
          const devResults = byDevice[device] || [];
          if (devResults.length === 0) return '';

          // 按批次分组
          const byBatch = {};
          for (const r of devResults) {
            const bid = r.batch_id || 'unknown';
            if (!byBatch[bid]) byBatch[bid] = [];
            byBatch[bid].push(r);
          }
          const batches = Object.entries(byBatch).sort((a, b) => b[0].localeCompare(a[0]));

          const devPass = devResults.filter(r => r.status === 'pass').length;
          const devFail = devResults.filter(r => r.status === 'fail').length;

          return `
          <div class="device-group">
            <div class="device-header" onclick="toggleGroup(this)">
              <span class="device-icon">${device === 'pc' ? '🖥' : '📱'}</span>
              <span>${device === 'pc' ? 'PC 端' : '移动端'}</span>
              <span class="device-summary">
                <span style="color:var(--pass);font-size:11px">✓${devPass}</span>
                ${devFail > 0 ? `<span style="color:var(--fail);font-size:11px">✕${devFail}</span>` : ''}
              </span>
              <span class="collapse-icon">▶</span>
            </div>
            <div class="device-body">
              ${batches.map(([batchId, batchResults]) => {
                const bPass = batchResults.filter(r => r.status === 'pass').length;
                const bFail = batchResults.filter(r => r.status === 'fail').length;
                const bWarn = batchResults.filter(r => r.status === 'warning').length;
                const timeStr = batchId.replace(/^(\d{8})-(\d{4})(\d{2})(\d{2})$/, '$1 $2:$3:$4');

                return `
                <div class="batch-group">
                  <div class="batch-header" onclick="toggleGroup(this)">
                    <span class="batch-time">批次 ${timeStr}</span>
                    <span class="batch-summary">
                      ${bPass > 0 ? `<span style="color:var(--pass)">✓${bPass}</span>` : ''}
                      ${bWarn > 0 ? `<span style="color:var(--warning)">!${bWarn}</span>` : ''}
                      ${bFail > 0 ? `<span style="color:var(--fail)">✕${bFail}</span>` : ''}
                    </span>
                    <span class="collapse-icon">▶</span>
                  </div>
                  <div class="batch-body" style="display:none">
                    ${batchResults.map(r => `
                      <div class="check-item">
                        <span class="check-icon ${r.status}">${iconMap[r.status]}</span>
                        <span class="check-label">${checkLabels[r.check_type] || r.check_type}</span>
                        ${r.load_time_ms ? `<span class="check-time">${r.load_time_ms}ms</span>` : ''}
                        ${r.error_message ? `<span class="check-msg" onclick="event.stopPropagation();showDetail('${escapeHtml(r.check_type)}', '${escapeHtml(r.status)}', '${escapeAttr(r.error_message)}', '${escapeAttr(r.details || '')}')">${escapeHtml(r.error_message.substring(0, 60))}</span>` : ''}
                        ${r.screenshot_path ? `<span class="check-screenshot" onclick="event.stopPropagation();showImage('${r.screenshot_path}', '${escapeHtml(r.page_name)}')">查看截图</span>` : ''}
                      </div>
                    `).join('')}
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');

  // 点击页面组标题时触发折叠
  setupCollapse();
}

function setupCollapse() {
  // 页面组默认展开
  document.querySelectorAll('.page-group-header').forEach(h => {
    const body = h.nextElementSibling;
    if (body) {
      body.style.display = 'block';
      h.querySelector('.collapse-icon').classList.add('open');
    }
  });
  // 设备和批次默认折叠
  document.querySelectorAll('.device-body, .batch-body').forEach(b => {
    b.style.display = 'none';
  });
}

function toggleGroup(header) {
  // 找到相邻的 body
  let el = header.nextElementSibling;
  if (!el || (!el.classList.contains('page-group-body') && !el.classList.contains('device-body') && !el.classList.contains('batch-body'))) {
    el = header.parentElement.querySelector('.page-group-body, .device-body, .batch-body');
  }
  if (!el) return;

  const icon = header.querySelector('.collapse-icon');
  if (el.style.display === 'none') {
    el.style.display = 'block';
    if (icon) icon.classList.add('open');
  } else {
    el.style.display = 'none';
    if (icon) icon.classList.remove('open');
  }
}

// ---- Single Page Check ----
async function runSelectedPageCheck() {
  const select = document.getElementById('pageSelect');
  const pageId = select?.value;
  if (!pageId) { alert('请先选择页面'); return; }
  await runPageCheck(pageId);
}

async function runSingleCheckTest() {
  const pageSelect = document.getElementById('pageSelect');
  const checkSelect = document.getElementById('checkTypeSelect');
  const deviceSelect = document.getElementById('deviceSelect');

  const pageId = pageSelect?.value;
  const checkType = checkSelect?.value;
  const deviceType = deviceSelect?.value || 'pc';

  if (!pageId) { alert('请先选择页面'); return; }
  if (!checkType) { alert('请先选择检查项'); return; }

  const btns = document.querySelectorAll('.btn-run-page, #btnRunTest, #btnRunCheck, #btnRunFull');
  btns.forEach(b => b.disabled = true);

  try {
    const res = await fetch(`/api/run-check/page/${pageId}/${checkType}/${deviceType}`, { method: 'POST' });
    const data = await res.json();
    if (!data.success) { alert(data.message); return; }

    const poll = setInterval(async () => {
      await refreshStatus();
      const sr = await fetch('/api/status');
      const sd = await sr.json();
      if (!sd.running) {
        clearInterval(poll);
        await refreshAll();
      }
    }, 2000);

    setTimeout(() => { clearInterval(poll); refreshAll(); }, 300000);
  } catch (err) {
    console.error('单项检查失败:', err);
  } finally {
    btns.forEach(b => b.disabled = false);
  }
}

async function runPageCheck(pageId) {
  const btns = document.querySelectorAll('.btn-run-page');
  btns.forEach(b => b.disabled = true);

  try {
    const res = await fetch(`/api/run-check/page/${pageId}`, { method: 'POST' });
    const data = await res.json();
    if (!data.success) { alert(data.message); return; }

    document.getElementById('statusDot').className = 'status-dot running';
    document.getElementById('statusText').textContent = '检查中...';

    // Poll until done
    const poll = setInterval(async () => {
      await refreshStatus();
      const sr = await fetch('/api/status');
      const sd = await sr.json();
      if (!sd.running) {
        clearInterval(poll);
        await refreshAll();
      }
    }, 2000);

    setTimeout(() => { clearInterval(poll); refreshAll(); }, 300000);
  } catch (err) {
    console.error('单页检查失败:', err);
  } finally {
    btns.forEach(b => b.disabled = false);
  }
}

// ---- Manual Triggers ----
async function triggerCheck(type) {
  const allBtns = document.querySelectorAll('#btnRunTest, #btnRunCheck, #btnRunFull, .btn-run-page');
  const urlMap = {
    test: '/api/run-check/test',
    daily: '/api/run-check',
    full: '/api/run-check/full',
  };

  allBtns.forEach(b => b.disabled = true);

  try {
    const res = await fetch(urlMap[type], { method: 'POST' });
    const data = await res.json();
    if (!data.success) { alert(data.message); allBtns.forEach(b => b.disabled = false); return; }

    const poll = setInterval(async () => {
      await refreshStatus();
      const sr = await fetch('/api/status');
      const sd = await sr.json();
      if (!sd.running) {
        clearInterval(poll);
        await refreshAll();
        allBtns.forEach(b => b.disabled = false);
      }
    }, 2000);

    setTimeout(() => { clearInterval(poll); refreshAll(); allBtns.forEach(b => b.disabled = false); }, 600000);
  } catch (err) {
    console.error('触发检查失败:', err);
    allBtns.forEach(b => b.disabled = false);
  }
}

// ---- Trend Chart ----
function renderTrendChart(historyData) {
  const canvas = document.getElementById('trendChart');
  if (!canvas) return;

  const dailyMap = {};
  for (const row of historyData) {
    if (!dailyMap[row.date]) dailyMap[row.date] = { pass: 0, fail: 0, warning: 0 };
    dailyMap[row.date][row.status] = (dailyMap[row.date][row.status] || 0) + row.count;
  }

  const dates = Object.keys(dailyMap).sort();
  const passData = dates.map(d => dailyMap[d].pass || 0);
  const failData = dates.map(d => dailyMap[d].fail || 0);
  const warnData = dates.map(d => dailyMap[d].warning || 0);

  if (trendChart) trendChart.destroy();

  trendChart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: dates,
      datasets: [
        { label: '通过', data: passData, backgroundColor: '#22c55e', borderRadius: 4 },
        { label: '警告', data: warnData, backgroundColor: '#f59e0b', borderRadius: 4 },
        { label: '失败', data: failData, backgroundColor: '#ef4444', borderRadius: 4 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1 } },
      },
      plugins: {
        legend: { position: 'bottom' },
        title: { display: true, text: '过去7天检查结果趋势', font: { size: 14 } },
      },
    },
  });
}

// ---- Image Modal ----
function showImage(screenshotPath, title) {
  const modal = document.getElementById('imageModal');
  document.getElementById('imageModalTitle').textContent = title;
  document.getElementById('imageModalBody').innerHTML = `<img src="/screenshots/${encodeURIComponent(screenshotPath)}" alt="截图" loading="lazy">`;
  modal.classList.add('active');
}

function closeImageModal() {
  document.getElementById('imageModal').classList.remove('active');
}

document.addEventListener('click', (e) => {
  if (e.target.id === 'imageModal') closeImageModal();
  if (e.target.id === 'detailModal') closeDetailModal();
});

// ---- Detail Modal ----
function showDetail(checkType, status, errorMessage, details) {
  const checkLabels = { page_load: '页面加载', content_display: '内容显示', cta: 'CTA 检查', form_display: '表单显示', form_submit: '表单提交' };
  const statusLabels = { pass: '通过', fail: '失败', warning: '警告' };

  document.getElementById('detailModalTitle').textContent = checkLabels[checkType] || checkType;
  let html = `
    <div style="margin-bottom:12px">
      <span style="font-weight:600">状态：</span>
      <span style="color:var(--${status === 'pass' ? 'pass' : status === 'fail' ? 'fail' : 'warning'})">${statusLabels[status] || status}</span>
    </div>
    <div style="margin-bottom:12px">
      <div style="font-weight:600;margin-bottom:4px">错误信息：</div>
      <div style="background:#f8fafc;padding:10px 14px;border-radius:6px;font-size:13px;white-space:pre-wrap;word-break:break-word">${escapeHtml(errorMessage || '无')}</div>
    </div>`;

  if (details) {
    let detailStr = details;
    try { detailStr = JSON.stringify(JSON.parse(details), null, 2); } catch (_) {}
    html += `
    <div>
      <div style="font-weight:600;margin-bottom:4px">详细信息：</div>
      <pre style="background:#f8fafc;padding:10px 14px;border-radius:6px;font-size:12px;overflow-x:auto;white-space:pre-wrap;word-break:break-word;max-height:300px">${escapeHtml(detailStr)}</pre>
    </div>`;
  }

  document.getElementById('detailModalBody').innerHTML = html;
  document.getElementById('detailModal').classList.add('active');
}

function closeDetailModal() {
  document.getElementById('detailModal').classList.remove('active');
}

// ---- Utils ----
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return (str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}
