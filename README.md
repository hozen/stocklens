# Stock Lens

独立的上市公司公开财务与 ICP（Company Information & Context Profile）研究站。

- `index.html` / `data.js`：财务、现金流、ROIC、估值、股息和公司比较；按证券代码索引。
- `research.html` / `data/research_<ticker>.json`：定性 ICP、公告、业务对象、长期跟踪及原始来源。
- `reports.js` / `report-cash-flows.json`：中报、三季报与现金流补充。
- `data/`：公开来源图表、逐笔合同底稿、地理数据及 ICP 索引。

初始快照迁移于 2026-12-27：43 只上市公司证券的量化数据，39 只证券的 ICP；暂无可迁移 ICP 的证券明确显示未收录。

不包含个人持仓、个人分类、交易流水、账户、密钥、用户访问历史。不要把 ABC/Pilot 的私人数据、私有仓库历史或账户信息放入本仓库；只更新公司公开数据和公开依据的研究内容。

原始财务数据日期、来源及缺失值保留。迁移不等同于逐项重新核验；以原始公告为准，中国化学中报部分旧数值已提示待核。GitHub Pages 直接托管静态文件，无需 API key。

本地浏览：`python -m http.server 8000`，访问 `http://localhost:8000/`。
