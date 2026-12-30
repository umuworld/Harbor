const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'../static');
const dom=new JSDOM('<div id="briefing-progress"></div>',{runScripts:'outside-only'});
for(const name of ['vendor/markdown-it.min.js','report-renderer.js'])dom.window.eval(fs.readFileSync(path.join(root,name),'utf8'));
const source=fs.readFileSync(path.join(root,'app-main.js'),'utf8');
const snippet=source.slice(source.indexOf('const topicSections'),source.indexOf('function renderBriefing(j)'));
const calls=[],pages=[];let pending;
const ctx={document:dom.window.document,HarborReport:dom.window.HarborReport,$:id=>dom.window.document.getElementById(id),state:{ai:true,enabled:false,briefings:[]},
  busy:(button,action)=>pending=action(),api:async(name,body)=>{calls.push({name,body});return {id:'retry-job'};},
  renderBriefing:()=>{},refreshStatus:async()=>{},page:n=>pages.push(n),toast:()=>{},briefingSequence:0,activeBriefing:null,selectedBriefing:null};
vm.createContext(ctx);vm.runInContext(snippet,ctx);
const job={status:'failed',error:'OpenAIConnectionError',reports:{daily_crypto:'saved'},topics:['BTC-USD','XAUT-USD','SPY']};
(async()=>{
 ctx.renderBriefingAlert(job,false);dom.window.document.querySelector('button').click();await pending;
 assert.equal(calls.length,1);assert.equal(calls[0].name,'briefing');assert.deepEqual(Array.from(calls[0].body.topics),['XAUT-USD','SPY']);assert.equal(job.reports.daily_crypto,'saved');
 ctx.state.enabled=true;ctx.renderBriefingAlert(job,false);assert.equal(dom.window.document.querySelector('button').disabled,true);
 ctx.state.enabled=false;ctx.state.ai=false;ctx.renderBriefingAlert(job,false);dom.window.document.querySelector('button').click();await pending;
 assert.equal(calls.length,1);assert.deepEqual(pages,['settings']);
 console.log('PASS: retry only missing topics, preserve completed report, auto guard, missing-model guard');
})().catch(error=>{console.error(error);process.exitCode=1;});
