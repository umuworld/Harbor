// NODE_PATH points to a test-only jsdom installation; the app has no Node runtime dependency.
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'../static');
const dom=new JSDOM('<div id="report"></div>',{runScripts:'outside-only'});
for(const name of ['vendor/markdown-it.min.js','report-renderer.js'])dom.window.eval(fs.readFileSync(path.join(root,name),'utf8'));
const {HarborReport}=dom.window,container=dom.window.document.getElementById('report');
const markdown='# 每日资讯\n**时间基准：北京时间 **\n\n---\n\n## 0. 数据可用性\n\n| 项目 | 状态 | 金额 | 概率 |\n|---|---|---:|---:|\n| 新闻 | ✅ 返回 | $9.37M | **97%** |\n| 宏观 | 缺失 | $1.28M | 70% |\n\n> ⚠️ 口径警示：**仅标题级**\n\n## 1. 当日消息\n\n1. **标题**来源 https://finance.yahoo.com/news/a-long-path\n2. [媒体](https://investing.com/news/a)\n\n<script>alert(1)</script>\n\n![bad](https://evil.example/tracker)\n\n[bad](javascript:alert(1))\n\n`** code **`';
HarborReport.render(container,markdown);
assert.equal(container.querySelectorAll('.report-card').length,3);
assert.equal(container.querySelectorAll('h1').length,1);
assert.equal(container.querySelectorAll('h2').length,2);
assert.equal(container.querySelectorAll('table').length,1);
assert.equal(container.querySelectorAll('tbody tr').length,2);
assert.equal(container.querySelectorAll('th.numeric').length,2);
assert.equal(container.querySelector('strong').textContent,'时间基准：北京时间');
assert.ok(container.querySelector('.report-callout.warning'));
assert.ok(container.querySelector('.report-badge.missing'));
assert.equal(container.querySelectorAll('script,img,iframe').length,0);
assert.equal(container.querySelectorAll('a').length,2);
assert.equal(container.querySelector('a').textContent,'Yahoo Finance ↗');
assert.equal(container.querySelector('a').target,'_blank');
assert.equal(container.querySelector('code').textContent,'** code **');
assert.equal(HarborReport.sourceLink('https://user:password@example.com/x'),null);
assert.equal(HarborReport.sourceLink('data:text/html,bad'),null);
const summary=HarborReport.errorSummary({error:'OpenAIConnectionError',reports:{daily_crypto:'ok'},topics:[1,2,3,4,5,6]});
assert.match(summary.detail,/1 \/ 6/);assert.match(summary.title,/部分/);
if(process.env.HARBOR_REPORT_FIXTURE){
 const job=JSON.parse(fs.readFileSync(process.env.HARBOR_REPORT_FIXTURE,'utf8'));
 HarborReport.render(container,job.reports.daily_crypto);
 assert.ok(container.querySelectorAll('table').length>=4);
 assert.ok(container.querySelectorAll('.report-card').length>=8);
 assert.ok(!container.textContent.includes('**'));
 assert.ok(!container.textContent.includes('https://'));
 console.log('Actual report:',container.querySelectorAll('.report-card').length,'cards,',container.querySelectorAll('table').length,'tables,',container.querySelectorAll('a').length,'source pills');
}
console.log('PASS: Markdown structure, malformed bold, table alignment, source pills, safe HTML, partial status');

assert.equal(HarborReport.sourceLink('https://finance.yahoo.com/news/a','Reuters').textContent,'Reuters · 经 Yahoo ↗');
assert.equal(HarborReport.sourceLink('https://news.google.com/rss/articles/a','CNBC').textContent,'CNBC · 经 Google News ↗');
assert.equal(HarborReport.sourceLink('https://example.com/a','<img onerror=alert(1)>').querySelector('img'),null);
