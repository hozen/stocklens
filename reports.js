const StockLensReports = (() => {
  const money = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2});
  const requests = new Map();
  let cashFlowRequest;
  const cashFields = [
    ['ocf', '经营活动现金流净额'],
    ['icf', '投资活动现金流净额'],
    ['cff', '筹资活动现金流净额'],
    ['capex', '资本开支（现金支出）'],
    ['fcf', '自由现金流（经营现金流减现金资本开支）'],
    ['reportedFcf', '自由现金流（公司口径，非 GAAP）'],
  ];

  function tickerFor(company) {
    const code = String(company.code).toUpperCase();
    if (company.market === 'cn') {
      if (/^[56]\d{5}$/.test(code)) return `${code}.SH`;
      if (/^[03]\d{5}$/.test(code)) return `${code}.SZ`;
    }
    if (company.market === 'hk' && /^\d{5}$/.test(code)) return `${code}.HK`;
    if (company.market === 'us' && /^[A-Z][A-Z0-9-]*$/.test(code)) {
      return `${code === 'BRKB' ? 'BRK-B' : code}.US`;
    }
    return null;
  }

  async function readJSON(url) {
    const response = await fetch(url, {cache: 'no-cache'});
    if (response.status === 404) return null;
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    return response.json();
  }

  function load(ticker, view) {
    if (!ticker) return Promise.resolve({filing: null, cash: []});
    if (!cashFlowRequest) {
      cashFlowRequest = readJSON('report-cash-flows.json').catch(error => {
        cashFlowRequest = null;
        throw error;
      });
    }
    if (view === 'reports' && !requests.has(ticker)) {
      const filing = readJSON(`data/research_${encodeURIComponent(ticker)}.json`).catch(error => {
        requests.delete(ticker);
        throw error;
      });
      requests.set(ticker, filing);
    }
    const filingRequest = view === 'reports' ? requests.get(ticker) : null;
    return Promise.allSettled([filingRequest, cashFlowRequest]).then(([filing, cash]) => ({
      filing: filing.value?.security?.ticker === ticker ? filing.value : null,
      cash: cash.value?.[ticker] || [],
      failed: filing.status === 'rejected' || cash.status === 'rejected',
    }));
  }

  function sourceLink(url, escape) {
    if (!/^https:\/\//i.test(url || '')) return '';
    return ` <a class="report-source" href="${escape(url)}" target="_blank" rel="noopener">原文</a>`;
  }

  function displayPeriod(period) {
    return period.replace(/\bH1\b/, '中报（上半年）');
  }

  function interimTables(filing, supplemental, escape) {
    const tables = new Map();
    for (const section of filing?.icp?.sections || []) {
      if (!['icp-quarterly-finance', 'icp-finance-capital'].includes(section.id)) continue;
      if (filing.security.ticker.endsWith('.HK') && /^https:\/\/static\.cninfo\.com\.cn\//i.test(section.meta?.source_url || '')) continue;
      for (const period of section.periods || []) {
        if (!/^\d{4} (?:H1\b|前三季度)/.test(period)) continue;
        const rows = (section.table || []).flatMap(metric => {
          const cell = metric.cells?.find(item => item.period === period);
          if (!Number.isFinite(cell?.value) || cell.is_missing) return [];
          if (section.id === 'icp-quarterly-finance' && cell.verification_status !== 'verified_pdf') return [];
          if (!cell.source_url && !cell.source_document_id) return [];
          return [[metric.label, cell.display || `${money.format(cell.value)} ${metric.unit || ''}`, cell.source_url]];
        });
        if (rows.length) {
          const notes = section.boundary || [];
          const scope = notes.filter((note, index) => index === 0 || /重述|非 GAAP/.test(note));
          tables.set(period, {rows, scope, url: section.meta?.source_url});
        }
      }
    }
    // These extracted A-share fields retain the source report's labels and amounts.
    if (/\.(SH|SZ)$/.test(filing?.security?.ticker || '')) {
      const updates = filing.icp?.sections?.find(section => section.id === 'icp-financials')?.updates || [];
      const periods = new Set(updates.filter(item => /^\d{4} H1$/.test(item.periodLabel)).map(item => item.periodLabel));
      for (const period of periods) {
        if (tables.has(period)) continue;
        const rows = new Map();
        for (const item of updates) {
          if (item.periodLabel !== period || !/^https:\/\//i.test(item.sourceUrl || '')) continue;
          if (!['营业收入', '归母净利润', '基本每股收益', '经营活动现金流', '经营现金流净额'].includes(item.metricName)) continue;
          if (!/^-?[\d,.]+\s*(亿元|万元|元|元\/股)$/.test(item.valueText)) continue;
          if (!rows.has(item.metricName)) rows.set(item.metricName, [item.metricName, item.valueText, item.sourceUrl]);
        }
        if (rows.size) tables.set(period, {rows: [...rows.values()]});
      }
    }
    for (const report of supplemental) {
      if (!report.summary || report.endDate.endsWith('-12-31')) continue;
      const rows = [
        ['revenue', '营业收入'], ['grossProfit', '毛利润'], ['operatingProfit', '营业利润'],
        ['netIncome', '归母净利润'], ['eps', '基本每股收益'], ['ocf', '经营活动现金流净额'],
      ].flatMap(([key, label]) => {
        const value = key === 'ocf' ? report.values.ocf : report.summary[key];
        if (!Number.isFinite(value)) return [];
        const denomination = report.currency === 'USD' ? 1e6 : 1e8;
        const perShare = report.currency === 'CNY' ? '元/股' : currencyLabels[report.currency] + '/股';
        const unit = key === 'eps' ? perShare : (denomination === 1e6 ? '百万' : '亿') + currencyLabels[report.currency];
        const amount = key === 'eps' ? value : value * amountUnits[report.unit] / denomination;
        return [[report.summaryLabels?.[key] || label, `${money.format(amount)} ${unit}`, report.sourceUrls?.[key] || report.sourceUrl]];
      });
      const existing = tables.get(report.period);
      if (!existing || (report.period.endsWith('H1') && rows.length >= existing.rows.length)) {
        const scope = report.currency === 'USD' ? [report.scope, `截至 ${report.endDate} · 累计`] : [report.scope];
        tables.set(report.period, {rows, scope, url: report.sourceUrl});
      }
    }
    return [...tables].sort(([a], [b]) => {
      return b.slice(0, 4).localeCompare(a.slice(0, 4)) || Number(b.includes('前三季度')) - Number(a.includes('前三季度'));
    }).map(([period, {rows, scope, url}]) => {
      const body = rows.map(([label, value, source]) => `<tr><th scope="row">${escape(label)}</th><td>${escape(value)}</td><td>${sourceLink(source, escape)}</td></tr>`).join('');
      return `<section class="report-section"><h3>${escape(displayPeriod(period))}${sourceLink(url, escape)}</h3>` +
        (scope?.length ? `<p class="muted">${escape(scope.join(' '))}</p>` : '') +
        `<div class="report-scroll"><table class="report-table"><tbody>${body}</tbody></table></div></section>`;
    }).join('');
  }

  const amountUnits = {元: 1, 万元: 1e4, 百万元: 1e6, 亿元: 1e8};
  const currencyLabels = {CNY: '人民币', HKD: '港元', USD: '美元'};

  function cashTables(reports, escape) {
    // Group only columns with matching period length, currency and statement scope.
    const groups = new Map();
    for (const report of reports) {
      if (!amountUnits[report.unit] || !currencyLabels[report.currency] || !report.scope) continue;
      const periodType = report.endDate.endsWith('-12-31') ? '年报' :
        (report.period.includes('前三季度') ? '前三季度（累计）' : '上半年（累计）');
      const scope = report.scope.replace(/ · 上年同期重述$/, '');
      const key = [periodType, report.currency, scope].join('|');
      if (!groups.has(key)) groups.set(key, {periodType, scope, reports: []});
      groups.get(key).reports.push(report);
    }
    const order = ['年报', '上半年（累计）', '前三季度（累计）'];
    const sections = [...groups.values()].sort((a, b) => order.indexOf(a.periodType) - order.indexOf(b.periodType)).map(group => {
      const reports = group.reports.sort((a, b) => b.endDate.localeCompare(a.endDate));
      const {currency} = reports[0];
      const denomination = currency === 'USD' ? 1e6 : 1e8;
      const headers = reports.map(report => `<th scope="col">${escape(report.endDate)}${report.scope.endsWith('上年同期重述') ? '（重述）' : ''}${sourceLink(report.sourceUrl, escape)}</th>`).join('');
      const rows = cashFields.flatMap(([key, label]) => {
        const values = reports.map(({values, unit, deriveFcf}) => {
          const value = key === 'fcf' && deriveFcf !== false && Number.isFinite(values.ocf) && Number.isFinite(values.capex)
            ? values.ocf - values.capex : values[key];
          return Number.isFinite(value) ? value * amountUnits[unit] / denomination : null;
        });
        if (!values.some(Number.isFinite)) return [];
        return [`<tr><th scope="row">${escape(label)}</th>${values.map((value, index) => {
          if (value === null) return '<td>—</td>';
          const url = reports[index].sourceUrls?.[key];
          return `<td>${money.format(value)}${sourceLink(url, escape)}</td>`;
        }).join('')}</tr>`];
      }).join('');
      const fcfFormula = reports[0].reportedFcfFormula;
      const note = fcfFormula ? `<p class="muted">${escape(fcfFormula)}</p>` : '';
      return {period: group.periodType, date: reports[0].endDate, html:
        `<section class="report-section"><h3>${escape(group.periodType)}</h3><p class="muted">${escape(group.scope)} · 单位：${denomination === 1e6 ? '百万' : '亿'}${escape(currencyLabels[currency])}</p>` +
        `<div class="report-scroll"><table class="report-table"><thead><tr><th scope="col">项目</th>${headers}</tr></thead><tbody>${rows}</tbody></table></div>${note}</section>`};
    });
    if (!sections.length) return '';
    const latest = sections.reduce((a, b) => a.date > b.date ? a : b).period;
    const periods = [...new Set(sections.map(section => section.period))];
    const buttons = periods.map(period => `<button type="button" class="tab" data-report-period="${escape(period)}" aria-pressed="${period === latest}">${escape(period)}</button>`).join('');
    const panels = sections.map(section => `<div data-report-panel="${escape(section.period)}"${section.period === latest ? '' : ' hidden'}>${section.html}</div>`).join('');
    return `<div class="report-periods" aria-label="现金流报告期">${buttons}</div>${panels}`;
  }

  function annualCash(company, graph) {
    const keys = ['ocf', 'ocf_per_share', 'free_cash_flow'];
    return keys.map(key => graph(company.metrics?.[key], key)).join('');
  }

  function mount(container, company, view, escape, graph) {
    const annual = view === 'cashflow' ? annualCash(company, graph) : '';
    container.innerHTML = '<p role="status" class="muted">正在加载财报数据…</p>';
    load(tickerFor(company), view).then(({filing, cash, failed}) => {
      if (!container.isConnected) return;
      const content = view === 'cashflow' ? cashTables(cash, escape) : interimTables(filing, cash, escape);
      const status = failed ? '部分财报数据加载失败。' : (content ? '' :
        (view === 'cashflow' ? '暂无已核验的现金流量表分项。' : '暂无已核验的中报或三季报数据。'));
      container.innerHTML = (status ? `<p role="status" class="muted">${status}</p>` : '') + content +
        (annual ? `<section class="report-section"><h3>年度现金流指标</h3><div class="grid">${annual}</div></section>` : '');
      const buttons = container.querySelectorAll('[data-report-period]');
      const panels = container.querySelectorAll('[data-report-panel]');
      for (const button of buttons) {
        button.onclick = () => {
          for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
          for (const panel of panels) panel.hidden = panel.dataset.reportPanel !== button.dataset.reportPeriod;
        };
      }
    });
  }

  return {mount};
})();
