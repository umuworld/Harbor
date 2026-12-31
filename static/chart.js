/* Local chart workspace. No account credentials or trading actions. */
'use strict';
/** @typedef {{id:string,name:string,icon:string,shortcut:string,drawingType:string,anchors:number,defaults:{color:string,width:number}}} ToolItem */
const toolGroupsConfig = [{"id": "cursor", "name": "光标工具组", "items": [{"id": "select", "name": "十字光标", "shortcut": "V", "drawingType": "cursor", "anchors": 0, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "dot", "name": "圆点", "shortcut": "无快捷键", "drawingType": "cursor", "anchors": 0, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "arrow", "name": "箭头", "shortcut": "无快捷键", "drawingType": "cursor", "anchors": 0, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "eraser", "name": "橡皮擦", "shortcut": "无快捷键", "drawingType": "cursor", "anchors": 0, "defaults": {"color": "#FFD700", "width": 1.5}}]}, {"id": "trend", "name": "线条与趋势", "items": [{"id": "trend", "name": "趋势线", "shortcut": "Alt+T", "drawingType": "trend", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "ray", "name": "射线", "shortcut": "Alt+R", "drawingType": "ray", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "info", "name": "信息线", "shortcut": "无快捷键", "drawingType": "info", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "extended", "name": "延伸线", "shortcut": "无快捷键", "drawingType": "extended", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "horizontal", "name": "水平线", "shortcut": "Alt+H", "drawingType": "horizontal", "anchors": 1, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "hray", "name": "水平射线", "shortcut": "Alt+J", "drawingType": "hray", "anchors": 1, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "vertical", "name": "垂直线", "shortcut": "Alt+V", "drawingType": "vertical", "anchors": 1, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "cross", "name": "交叉线", "shortcut": "无快捷键", "drawingType": "cross", "anchors": 1, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "channel", "name": "平行通道", "shortcut": "无快捷键", "drawingType": "channel", "anchors": 3, "defaults": {"color": "#FFD700", "width": 1.5}}]}, {"id": "fib", "name": "斐波那契与江恩", "items": [{"id": "fib", "name": "斐波那契回撤", "shortcut": "Alt+F", "drawingType": "fib", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "fibext", "name": "基于趋势的斐波那契扩展", "shortcut": "无快捷键", "drawingType": "fibext", "anchors": 3, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "fibchannel", "name": "斐波那契通道", "shortcut": "无快捷键", "drawingType": "fibchannel", "anchors": 3, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "fibtime", "name": "斐波那契时区", "shortcut": "无快捷键", "drawingType": "fibtime", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "fibfan", "name": "斐波那契速度阻力扇", "shortcut": "无快捷键", "drawingType": "fibfan", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "fibcircles", "name": "斐波那契圈", "shortcut": "无快捷键", "drawingType": "fibcircles", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "fibspiral", "name": "斐波那契螺旋", "shortcut": "无快捷键", "drawingType": "fibspiral", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "gannbox", "name": "江恩箱", "shortcut": "无快捷键", "drawingType": "gannbox", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "gannsquare", "name": "江恩正方", "shortcut": "无快捷键", "drawingType": "gannsquare", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1}}, {"id": "gannfan", "name": "江恩扇", "shortcut": "无快捷键", "drawingType": "gannfan", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1}}]}, {"id": "shapes", "name": "几何与形态标注", "items": [{"id": "rect", "name": "矩形", "shortcut": "无快捷键", "drawingType": "rect", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "rotated", "name": "旋转矩形", "shortcut": "无快捷键", "drawingType": "rotated", "anchors": 3, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "path", "name": "折线路径", "shortcut": "无快捷键", "drawingType": "path", "anchors": -1, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "circle", "name": "圆形", "shortcut": "无快捷键", "drawingType": "circle", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "ellipse", "name": "椭圆", "shortcut": "无快捷键", "drawingType": "ellipse", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "priceRange", "name": "价格范围测量尺", "shortcut": "无快捷键", "drawingType": "priceRange", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "text", "name": "文本标注", "shortcut": "无快捷键", "drawingType": "text", "anchors": 1, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "callout", "name": "气泡注释", "shortcut": "无快捷键", "drawingType": "callout", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}]}, {"id": "controls", "name": "测量与管理辅助", "items": [{"id": "ruler", "name": "测量工具", "shortcut": "无快捷键", "drawingType": "ruler", "anchors": 2, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "magnet", "name": "磁铁吸附", "shortcut": "无快捷键", "drawingType": "control", "anchors": 0, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "lock", "name": "锁定所有画线", "shortcut": "无快捷键", "drawingType": "control", "anchors": 0, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "hide", "name": "隐藏所有画线", "shortcut": "无快捷键", "drawingType": "control", "anchors": 0, "defaults": {"color": "#FFD700", "width": 1.5}}, {"id": "removeAll", "name": "批量删除画线", "shortcut": "无快捷键", "drawingType": "control", "anchors": 0, "defaults": {"color": "#FFD700", "width": 1.5}}]}];
const toolIconPaths={cursor:'M12 2v20M2 12h20M8 8h8v8H8z',trend:'M3 20L21 4M15 4h6v6',fib:'M3 4h18M3 9h18M3 15h18M3 20h18M4 3l16 18',shapes:'M4 5h16v14H4zM4 19L20 5',controls:'M3 7h18v10H3zM7 7v5M12 7v7M17 7v5'};
const itemIconPaths={select:'M12 2v20M2 12h20',dot:'M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0',arrow:'M6 3v17l5-6 7-2z',eraser:'M3 15l10-12 8 7-10 12H8z',trend:'M3 21L21 3',ray:'M3 21L21 3M15 3h6v6',info:'M3 19L21 5M3 5h18M3 3v4M21 3v4',extended:'M1 23L23 1M2 16v6h6M16 2h6v6',horizontal:'M1 12h22',hray:'M4 12h18M17 7l5 5-5 5M4 9v6',vertical:'M12 1v22',cross:'M12 1v22M1 12h22',channel:'M2 13L20 3M4 21L22 11',fib:'M3 3h18M3 9h18M3 14h18M3 21h18',fibext:'M2 19l6-9 5 6 8-13M12 3h10M12 8h10',fibchannel:'M2 10L19 2M2 16L22 6M5 22L22 14',fibtime:'M3 2v20M6 2v20M11 2v20M20 2v20',fibfan:'M2 22L5 2M2 22L14 2M2 22L22 9',fibcircles:'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',fibspiral:'M12 12c-3-3 4-6 6-1s-5 12-11 7S1 2 12 2',gannbox:'M3 3h18v18H3zM3 3l18 18M3 21L21 3M12 3v18M3 12h18',gannsquare:'M3 3h18v18H3zM3 21L21 3M3 12h18',gannfan:'M2 22L5 2M2 22L12 2M2 22L22 2M2 22L22 12M2 22L22 19',rect:'M3 5h18v14H3z',rotated:'M3 12L17 3l5 9-14 9z',path:'M2 20l6-13 7 8 7-12',circle:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0',ellipse:'M2 12a10 6 0 1 0 20 0a10 6 0 1 0-20 0',priceRange:'M8 3h8M12 3v18M8 21h8M8 7l4-4 4 4',text:'M3 4h18M12 4v17M7 21h10',callout:'M3 3h18v13H9l-6 6z',ruler:'M2 7h20v10H2zM6 7v5M10 7v3M14 7v5M18 7v3',magnet:'M4 3v11a8 8 0 0 0 16 0V3h-5v11a3 3 0 0 1-6 0V3z',lock:'M6 10V7a6 6 0 0 1 12 0v3M4 10h16v12H4z',hide:'M2 12Q12 0 22 12Q12 24 2 12M2 2l20 20',removeAll:'M3 5h18M8 5V2h8v3M5 5l1 17h12l1-17M10 9v9M14 9v9'};
for(const group of toolGroupsConfig)for(const item of group.items)item.icon=`<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="${itemIconPaths[item.id]||toolIconPaths[group.id]}"/></svg>`;
const drawingDefinitions=Object.fromEntries(toolGroupsConfig.flatMap(g=>g.items).map(t=>[t.id,t]));
const ChartMath = (() => {
  function sma(a,n) {let sum=0;return a.map((v,i)=>{sum+=v;if(i>=n)sum-=a[i-n];return i>=n-1?sum/n:null;});}
  function ema(a,n) {let seed=[],last=null;return a.map(v=>{if(v===null)return null;if(last===null){seed.push(v);if(seed.length<n)return null;last=seed.reduce((s,x)=>s+x,0)/n;}else last=v*2/(n+1)+last*(1-2/(n+1));return last;});}
  function rsi(a,n=14) {let gain=0,loss=0;return a.map((v,i)=>{if(!i)return null;const d=v-a[i-1];if(i<=n){gain+=Math.max(d,0)/n;loss+=Math.max(-d,0)/n;}else{gain=(gain*(n-1)+Math.max(d,0))/n;loss=(loss*(n-1)+Math.max(-d,0))/n;}return i<n?null:loss===0?(gain===0?50:100):100-100/(1+gain/loss);});}
  function boll(a,n=20,mult=2) {const mid=sma(a,n);return {mid,upper:mid.map((m,i)=>m===null?null:m+mult*Math.sqrt(a.slice(i-n+1,i+1).reduce((s,v)=>s+(v-m)**2,0)/n)),lower:mid.map((m,i)=>m===null?null:m-mult*Math.sqrt(a.slice(i-n+1,i+1).reduce((s,v)=>s+(v-m)**2,0)/n))};}
  function macd(a,f=12,l=26,g=9) {const fast=ema(a,f),slow=ema(a,l),line=a.map((_,i)=>slow[i]===null?null:fast[i]-slow[i]),signal=ema(line,g);return {line,signal,hist:line.map((v,i)=>signal[i]===null?null:v-signal[i])};}
  function vwap(bars){let sum=0,volume=0,day='';return bars.map(b=>{const d=new Date(b.t).toISOString().slice(0,10);if(d!==day){sum=0;volume=0;day=d;}sum+=(b.high+b.low+b.close)/3*b.volume;volume+=b.volume;return volume?sum/volume:null;});}
  function kdj(bars,n=9,ks=3,ds=3){let k=50,d=50;const K=[],D=[],J=[];bars.forEach((b,i)=>{if(i<n-1){K.push(null);D.push(null);J.push(null);return;}const w=bars.slice(i-n+1,i+1),hi=Math.max(...w.map(b=>b.high)),lo=Math.min(...w.map(b=>b.low)),r=hi===lo?50:100*(b.close-lo)/(hi-lo);k=((ks-1)*k+r)/ks;d=((ds-1)*d+k)/ds;K.push(k);D.push(d);J.push(3*k-2*d);});return {K,D,J};}
  function sar(bars,step=.02,maximum=.2){const out=bars.map(()=>null);if(bars.length<2)return out;let up=bars[1].close>=bars[0].close,ep=up?Math.max(bars[0].high,bars[1].high):Math.min(bars[0].low,bars[1].low),v=up?Math.min(bars[0].low,bars[1].low):Math.max(bars[0].high,bars[1].high),af=step;out[1]=v;for(let i=2;i<bars.length;i++){const b=bars[i];v+=af*(ep-v);v=up?Math.min(v,bars[i-1].low,bars[i-2].low):Math.max(v,bars[i-1].high,bars[i-2].high);if(up?b.low<v:b.high>v){up=!up;v=ep;ep=up?b.high:b.low;af=step;}else if(up?b.high>ep:b.low<ep){ep=up?b.high:b.low;af=Math.min(maximum,af+step);}out[i]=v;}return out;}
  function atr(bars,n=14){let last=null,sum=0;return bars.map((b,i)=>{const tr=i?Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)):b.high-b.low;if(i<n){sum+=tr;if(i===n-1)last=sum/n;}else last=(last*(n-1)+tr)/n;return last;});}
  // Geometry is specified in screen pixels, then converted to the 1000-unit SVG.
  function layout(width,height,panelCount=0) {
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<=104||height<=0)return null;
    const count=Math.max(0,Math.min(5,Math.floor(panelCount))),unit=1000/width;
    const minHeight=248+count*88,actualHeight=Math.max(height,minHeight);
    const priceTop=32*unit,priceBottom=(actualHeight-36-count*88)*unit;
    const plotLeft=12*unit,plotRight=1000-92*unit,plotWidth=plotRight-plotLeft;
    return {unit,minHeight,height:actualHeight*unit,priceTop,priceBottom,plotLeft,plotRight,plotWidth,axisX:plotRight+8*unit,tickCount:Math.max(2,Math.min(8,Math.floor(plotWidth/unit/140)+1)),gridBottom:(actualHeight-28)*unit,axisY:(actualHeight-12)*unit,
      panels:Array.from({length:count},(_,i)=>{const top=priceBottom+(10+i*88)*unit;return {top,labelY:top+13*unit,plotTop:top+22*unit,bottom:top+76*unit};})};
  }
  function indexX(index,start,count,geometry) {return geometry.plotLeft+(index-start+.5)*geometry.plotWidth/count;}
  function indexAtX(x,start,count,geometry) {return start+(x-geometry.plotLeft)*count/geometry.plotWidth-.5;}
  function candleWidth(count,geometry) {return Math.max(2*geometry.unit,geometry.plotWidth/count*.64);}
  // Display only: exchange candle timestamps and boundaries remain unchanged.
  const beijingISO=t=>new Date(t+8*3600000).toISOString();
  function timeAxisLabel(t,period,previous=null) {
    const value=beijingISO(t);
    if(period==='1Mutc')return value.slice(0,7);
    if(['1m','5m','15m','1H','4H'].includes(period)) {
      const time=value.slice(11,16),changed=previous===null||beijingISO(previous).slice(0,10)!==value.slice(0,10);
      return changed?value.slice(5,10)+' '+time:time;
    }
    return value.slice(5,10);
  }
  // The second collection wins at matching timestamps (live updates replace stale OHLCV).
  function mergeCandles(previous,incoming) {
    const rows=new Map();
    for(const candle of [...previous,...incoming])if(candle&&Number.isFinite(candle.t))rows.set(candle.t,candle);
    return [...rows.values()].sort((a,b)=>a.t-b.t);
  }
  function nextCandleTime(t,period) {
    if(period==='1Mutc'){const d=new Date(t);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);}
    const duration={'1m':60000,'5m':300000,'15m':900000,'1H':3600000,'4H':14400000,'1Dutc':86400000,'3Dutc':259200000,'1Wutc':604800000}[period];
    return duration?t+duration:null;
  }
  function cacheExpired(previous,incoming,period) {
    if(!previous.length||!incoming.length)return false;
    const next=nextCandleTime(previous.at(-1).t,period);
    return next!==null&&incoming[0].t>next;
  }
  // Empty future slots have real time coordinates, but never invented OHLCV.
  function futureTime(last,offset,period) {
    if(period==='1Mutc'){
      const d=new Date(last),n=Math.floor(offset),a=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+n,1),b=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+n+1,1);
      return a+(offset-n)*(b-a);
    }
    return last+offset*(nextCandleTime(last,period)-last);
  }
  function timeAtIndex(rows,index,period) {
    const last=rows.length-1;
    if(index>=last)return futureTime(rows[last].t,index-last,period);
    const j=Math.max(0,Math.floor(index));return rows[j].t+(index-j)*(rows[j+1].t-rows[j].t);
  }
  function indexAtTime(rows,t,period) {
    const last=rows.length-1,anchor=rows[last].t;
    if(t>=anchor){
      if(period==='1Mutc'){
        const a=new Date(anchor),b=new Date(t),n=(b.getUTCFullYear()-a.getUTCFullYear())*12+b.getUTCMonth()-a.getUTCMonth(),start=futureTime(anchor,n,period),stop=futureTime(anchor,n+1,period);
        return last+n+(t-start)/(stop-start);
      }
      return last+(t-anchor)/(nextCandleTime(anchor,period)-anchor);
    }
    let l=0,r=last;while(l<r){const m=Math.floor((l+r)/2);if(rows[m].t<t)l=m+1;else r=m;}
    const i=Math.max(1,l);return i-1+(t-rows[i-1].t)/(rows[i].t-rows[i-1].t);
  }
  function maxViewportEnd(length,count){return length+Math.floor(count*.8);}
  // Preserve the last visible candle by timestamp when the rolling history shifts.
  function viewportEnd(previous,next,end,count) {
    if(!next.length)return 0;
    if(!previous.length)return next.length;
    if(end>=previous.length)return next.length+(end-previous.length);
    const anchor=previous[Math.max(0,Math.min(previous.length-1,Math.ceil(end)-1))].t;
    let lo=0,hi=next.length;
    while(lo<hi){const mid=Math.floor((lo+hi)/2);if(next[mid].t<=anchor)lo=mid+1;else hi=mid;}
    return Math.min(next.length,Math.max(Math.min(count,next.length),lo));
  }
  return {atr,toolGroupsConfig,sma,ema,rsi,boll,macd,vwap,sar,kdj,layout,indexX,indexAtX,candleWidth,beijingISO,timeAxisLabel,viewportEnd,mergeCandles,nextCandleTime,cacheExpired,futureTime,timeAtIndex,indexAtTime,maxViewportEnd};
})();
if(typeof module!=='undefined') module.exports=ChartMath;
// One owner for all drawing popovers, with explicit lifecycle cleanup.
function createDrawingMenus(doc) {
 const entries=new Map(),events=new AbortController();
 let activeSubmenuId=null;
 function close(restoreFocus=false){
  const previous=entries.get(activeSubmenuId);activeSubmenuId=null;
  for(const entry of entries.values()){entry.setVisible(false);entry.trigger.setAttribute('aria-expanded','false');}
  if(restoreFocus&&previous)previous.trigger.focus();
 }
 function toggle(id){
  const next=activeSubmenuId===id?null:id;close();
  if(next&&entries.has(next)){activeSubmenuId=next;const entry=entries.get(next);entry.setVisible(true);entry.trigger.setAttribute('aria-expanded','true');}
 }
 function register(id,container,trigger,popup,setVisible=show=>popup.hidden=!show){
  popup.id='drawing-menu-'+id;trigger.setAttribute('aria-controls',popup.id);trigger.setAttribute('aria-expanded','false');
  entries.set(id,{container,trigger,setVisible});setVisible(false);
  trigger.addEventListener('click',e=>{e.preventDefault();toggle(id);},{signal:events.signal});
 }
 doc.addEventListener('pointerdown',e=>{
  const current=entries.get(activeSubmenuId);
  if(current&&!current.container.contains(e.target))close();
 },{capture:true,signal:events.signal});
 doc.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&activeSubmenuId!==null){e.preventDefault();e.stopPropagation();close(true);}
 },{capture:true,signal:events.signal});
 return {register,close,destroy(){close();events.abort();entries.clear();},get activeSubmenuId(){return activeSubmenuId;}};
}
if(typeof document!=='undefined') window.HarborChart=(()=>{
 const $=id=>document.getElementById(id), svg=$('chart'), canvas=$('chart-canvas');
 const canvasCtx=canvas&&typeof canvas.getContext==='function'?canvas.getContext('2d',{alpha:false}):null;
 const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const names=Object.fromEntries(Object.values(drawingDefinitions).map(t=>[t.id,t.name]));
 const periods={'1m':'1分钟','5m':'5分钟','15m':'15分钟','1H':'一小时','4H':'四小时','1Dutc':'一日','3Dutc':'三日','1Wutc':'一周','1Mutc':'一月'};
 // Muted indicator & Fib palettes keep K-lines as the unambiguous visual focal point.
 const legacyStudyColors=['#F5A623','#29B6F6','#AB47BC','#E0E0E0'];
 const colors=['#C99A4E','#5A9EC4','#9A74AC','#9AA3B0','#6FA37A','#C47478'];
 const fibLevels=[{r:0,color:'#8a94a6'},{r:.236,color:'#c47882'},{r:.382,color:'#c89e5a'},{r:.5,color:'#7eab78'},{r:.618,color:'#4fa896'},{r:.786,color:'#5c9eb8'},{r:1,color:'#8a94a6'},{r:1.272,color:'#778dc2'},{r:1.618,color:'#9c82bf'}];
 const isFibLayer=t=>t==='fib'||t.startsWith('fib')||t.startsWith('gann');
 let syncQuickToolbar=()=>{},studiesHiddenSnapshot=null,cnColorMode=false;
 try{cnColorMode=localStorage.getItem('harbor.chart.cnColorMode')==='1';}catch{}
 const upHex=()=>cnColorMode?'#ff6477':'#27d3b2';
 const downHex=()=>cnColorMode?'#27d3b2':'#ff6477';
 let hoveredShape=null,channelBase=null,menuController=null,magnet=false,locked=false,cursorMode='select',pathPoints=[];
 let model=null, bars=[], key='',shapes=[], history=[], selected=null,tool='select',first=null,hidden=false,drag=null,hover=null;
 let canvasHeight=580,unit=1,priceTop=32,count=80,end=0,low=0,high=1,priceBottom=400,plotLeft=12,plotRight=908,plotWidth=896,axisX=916,geometry=null,overlays=[],panels=[],bollBand=null;
 let renderRaf=0,wheelRaf=0,gestureRaf=0,wheelZoomFactor=1,wheelPanShift=0,lastWheelTs=0,lastViewBox='',lastHistStatus='',lastLeftLabel='',lastLeftDisabled=null,lastHitMarkup='';
 let gestureActive=false,gestureStartCount=80,gestureScale=1;
 function scheduleRender(){
  if(typeof requestAnimationFrame!=='function'){render();return;}
  if(renderRaf)return;
  renderRaf=requestAnimationFrame(()=>{renderRaf=0;render();});
 }
 function cancelScheduled(){
  if(renderRaf&&typeof cancelAnimationFrame==='function'){cancelAnimationFrame(renderRaf);renderRaf=0;}
  if(wheelRaf&&typeof cancelAnimationFrame==='function'){cancelAnimationFrame(wheelRaf);wheelRaf=0;}
  if(gestureRaf&&typeof cancelAnimationFrame==='function'){cancelAnimationFrame(gestureRaf);gestureRaf=0;}
  wheelZoomFactor=1;wheelPanShift=0;gestureActive=false;gestureScale=1;
 }
 let historyEpoch=0,historyLoading=false,historyMore=true,historyError='',historyNotice='',pendingHistory=null,lastHistoryRequest=-Infinity,viewRevision=0;
 const views=new Map();
 const contextKey=(inst,period,environment)=>'harbor.drawings.v1:'+environment+':'+inst+':'+period;
 function saveView(){
  if(!model||!bars.length)return;
  views.delete(key);views.set(key,{model,bars,count,end,historyMore,shapes,history});
  while(views.size>12)views.delete(views.keys().next().value);
 }
 let settings={ma:true,maPeriods:[10,60,120,256],ema:false,emaPeriods:[9,21,55,200],boll:false,volume:true,rsi:false,macd:false};
 try {const stored=JSON.parse(localStorage.getItem('harbor.chart.indicators.v1'));if(stored&&typeof stored==='object'){
  for(const k of ['ma','ema','boll','volume','rsi','macd'])if(typeof stored[k]==='boolean')settings[k]=stored[k];
  for(const k of ['maPeriods','emaPeriods'])if(Array.isArray(stored[k])&&stored[k].length&&stored[k].every(n=>Number.isInteger(n)&&n>=2&&n<=300))settings[k]=[...new Set(stored[k])];
 }}catch{}
 for(const k of ['ma','ema','boll','volume','rsi','macd'])$('ind-'+k).checked=!!settings[k];
 $('ma-periods').value=settings.maPeriods.join(',');$('ema-periods').value=settings.emaPeriods.join(',');
 const studyDefs={atr:['ATR','真实波幅','副图','真实波幅的 Wilder / RMA 平滑',[14]],ma:['MA','移动平均线','主图','多周期简单均线',[10,60,120,256]],ema:['EMA','指数移动平均','主图','对近期价格赋予更高权重',[9,21,55,200]],boll:['BOLL','布林带','主图','周期、标准差倍数',[20,2]],sar:['SAR','抛物线转向','主图','加速步长、最大加速因子',[.02,.2]],vwap:['VWAP','成交量加权均价','主图','按 UTC 自然日重置；日线及以上每根独立',[]],volume:['VOL','成交量与量均线','副图','成交量及指定周期均线',[5,10]],macd:['MACD','平滑异同移动平均','副图','快线、慢线、信号线周期；柱值为 DIF−DEA',[12,26,9]],rsi:['RSI','相对强弱指标','副图','Wilder 平滑法',[14]],kdj:['KDJ','随机指标','副图','回看周期、K 平滑、D 平滑；初值 50',[9,3,3]]};
 const defaultStudyWidth=k=>studyDefs[k][2]==='主图'?1:1.3;
 let studyOptions={};
 try{const saved=JSON.parse(localStorage.getItem('harbor.chart.studies.v2')||'{}');for(const k of Object.keys(studyDefs)){const v=saved[k];if(v&&typeof v.enabled==='boolean'&&Array.isArray(v.params)&&v.params.every(Number.isFinite)&&Array.isArray(v.colors)&&v.colors.length>=4&&v.colors.length<=6&&v.colors.every(c=>/^#[0-9a-f]{6}$/i.test(c))){try{validateStudy(k,v.params);studyOptions[k]=v;}catch{}}}}catch{}
 for(const k of Object.keys(studyDefs))if(!studyOptions[k])studyOptions[k]={enabled:!!settings[k],hidden:false,params:k==='ma'?settings.maPeriods:k==='ema'?settings.emaPeriods:studyDefs[k][4],colors:colors.slice(0,4),width:defaultStudyWidth(k)};
 for(const [k,o] of Object.entries(studyOptions)){o.lineVisible=Array.isArray(o.lineVisible)?o.lineVisible:[];o.width=Number.isFinite(o.width)?Math.min(4,Math.max(1,o.width)):defaultStudyWidth(k);o.reverseVolume=o.reverseVolume===true;}
 // One-time upgrade for untouched legacy factory defaults without overwriting custom user styles.
 try{if(localStorage.getItem('harbor.chart.studies.styleVersion')!=='2'){let migrated=false;for(const [k,o] of Object.entries(studyOptions)){if(studyDefs[k][2]==='主图'&&o.width===1.6){o.width=1;migrated=true;}if(o.colors.slice(0,4).map(c=>c.toUpperCase()).join(',')===legacyStudyColors.join(',')){o.colors=colors.slice(0,4).concat(o.colors.slice(4));migrated=true;}}if(migrated)localStorage.setItem('harbor.chart.studies.v2',JSON.stringify(studyOptions));localStorage.setItem('harbor.chart.studies.styleVersion','2');}}catch{}
 const indicatorConfigs=Object.entries(studyDefs).map(([id,d])=>({id,name:d[1],abbr:d[0],pane:d[2]==='主图'?'main':'sub',defaultParams:d[4],defaultColors:colors.slice(0,4),lineWidth:defaultStudyWidth(id),compute:id}));
 function validateStudy(k,p){if(k==='vwap'){if(p.length)throw Error('VWAP 使用 UTC 日内口径，无周期参数');return;}if(k==='ma'||k==='ema'){if(!p.length||p.length>6||p.some(n=>!Number.isInteger(n)||n<2||n>300))throw Error('请输入 1–6 个周期，整数 2–300');return;}if(p.length!==studyDefs[k][4].length)throw Error('参数数量不正确');if(k==='sar'){if(p[0]<=0||p[0]>p[1]||p[1]>1)throw Error('SAR 需满足 0 < 步长 ≤ 上限 ≤ 1');return;}if(p.some((n,i)=>k==='boll'&&i===1?n<=0||n>10:!Number.isInteger(n)||n<2||n>300))throw Error('周期为整数 2–300；布林倍数为 0–10');if(k==='macd'&&p[0]>=p[1])throw Error('MACD 快线周期必须小于慢线');}
 function saveStudies(){try{localStorage.setItem('harbor.chart.studies.v2',JSON.stringify(studyOptions));}catch{reportError('指标设置无法保存');}if(model)refreshChart();else studyStrip();}
 const api={period:'1H',onPeriod:()=>{},onHistory:null,onColorModeChange:null,cnColors:()=>cnColorMode,toggleCnColors:()=>{cnColorMode=!cnColorMode;try{localStorage.setItem('harbor.chart.cnColorMode',cnColorMode?'1':'0');}catch{}if(model){render();studyStrip();}if(typeof api.onColorModeChange==='function')api.onColorModeChange(cnColorMode);return cnColorMode;},hasData:()=>!!model,editing:()=>!!drag||!!first,matches:(inst,period,environment)=>!!model&&model.instId===inst&&model.period===period&&model.environment===environment};
 api.chatContext=()=>{if(!model||!bars.length)return null;const last=v=>Array.isArray(v)?v.at(-1):null;const indicators=overlays.map(o=>({name:o.name,value:last(o.values)}));for(const p of panels){for(const k of ['values','line','signal','hist','K','D','J'])if(Array.isArray(p[k]))indicators.push({name:p.name+' '+k,value:last(p[k])});(p.averages||[]).forEach((v,i)=>indicators.push({name:p.name+' 量均线 '+(studyOptions.volume.params[i]||i),value:last(v)}));}return {symbol:model.instId,period:model.period,environment:model.environment,asOf:bars.at(-1).t,quote:{price:Number(model.ticker?.last)||bars.at(-1).close,time:Number(model.ticker?.ts)||bars.at(-1).t,confirmed:bars.at(-1).confirmed},indicators,drawings:shapes.slice(-20).map(s=>({type:s.type,locked:!!s.locked,points:s.points.slice(0,8),text:(s.text||'').slice(0,200),levels:s.type==='fib'?fibLevels.map(l=>({ratio:l.r,price:s.points[1].p+(s.points[0].p-s.points[1].p)*l.r})):undefined}))};};
 api.cachedData=(inst,period,environment)=>views.get(contextKey(inst,period,environment))?.model||null;
 const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:Math.abs(n)<1?6:2});
 const date=t=>ChartMath.beijingISO(t).slice(0,16).replace('T',' ');
 const line=(x1,y1,x2,y2,color,width=1,extra='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width*unit}" ${extra}/>`;
 const text=(x,y,s,color='#8c98aa',size=12,extra='')=>`<text x="${x}" y="${y}" fill="${color}" font-size="${size*unit}" ${extra}>${escape(s)}</text>`;
 // The compact layout hides the footer hint, so errors also use the app's visible toast.
 function reportError(message){$('chart-hint').textContent=message;if(typeof window.toast==='function')window.toast(message,true);else{const notice=$('toast');if(notice){notice.textContent=message;notice.className='error';notice.style.display='block';}}}
 function persist(){try{localStorage.setItem(key,JSON.stringify(shapes));$('chart-hint').textContent='画线已保存在此浏览器 · 按产品、环境和周期分别保存。Esc 取消，Delete 删除。';}catch{reportError('本机存储不可用，画线未保存，请勿关闭页面。');}}
 function remember(){history.push(JSON.stringify(shapes));if(history.length>50)history.shift();}
 function updateHistoryStatus(){
  const status=$('chart-history-status'),left=$('chart-left');
  const intradayTip=['1m','5m','15m','1H','4H'].includes(api.period)?'（切换日线/周线可看多年历史）':'';
  const nextStatus=!model?'':historyLoading?(pendingHistory?'历史已收到，完成画线或拖动后显示…':'正在加载更早行情…'):historyError?'加载失败：'+historyError+' · 点击「重试更早」':!historyMore?'已到最早可用历史 · 共 '+bars.length+' 根'+intradayTip:historyNotice||'已加载 '+bars.length+' 根 · 向左拖动或双指横滑查看更早行情';
  const nextLeft=historyLoading?'加载更早…':historyError?'重试更早':'← 更早';
  const nextDisabled=!model||historyLoading||(!historyMore&&start()===0);
  if(status&&nextStatus!==lastHistStatus){status.textContent=nextStatus;lastHistStatus=nextStatus;}
  if(nextLeft!==lastLeftLabel){left.textContent=nextLeft;lastLeftLabel=nextLeft;}
  if(nextDisabled!==lastLeftDisabled){left.disabled=nextDisabled;lastLeftDisabled=nextDisabled;}
 }
 function resetHistory(){historyEpoch++;historyLoading=false;historyMore=true;historyError='';historyNotice='';pendingHistory=null;lastHistoryRequest=-Infinity;viewRevision++;updateHistoryStatus();}
 function refreshChart(){
  indicators();svg.parentElement.classList.toggle('many-panels',panels.length>1);
  const liveText=model?.liveStatus||model?.sessionLabel||'实时同步';
  $('chart-caption').textContent=(periods[api.period]||api.period)+' · 北京时间（UTC+8） · 已加载 '+bars.length+' 根 · '+liveText;
  render();list();
  const swatch=o=>`<i class="study-swatch${o.dash?' dashed':''}" style="border-color:${o.color};background:${o.color}"></i>`;
  $('chart-legend').innerHTML=overlays.map(o=>`<span class="study-value">${swatch(o)}<b>${escape(o.name)}</b><span>${o.values.at(-1)==null?'数据不足':fmt(o.values.at(-1))}</span>`).join('');
  studyStrip();
 }
 function requestIsCurrent(request){return !!model&&request.epoch===historyEpoch&&request.key===key&&request.period===api.period;}
 function applyHistory(request,result){
  if(!requestIsCurrent(request))return;
  if(api.editing()){pendingHistory={request,result};updateHistoryStatus();return;}
  pendingHistory=null;
  const older=ChartMath.mergeCandles([],result.candles).filter(c=>c.t<request.before),previous=bars;
  bars=ChartMath.mergeCandles(older,bars); // Preserve newer live values on any overlap.
  end=ChartMath.viewportEnd(previous,bars,end,count);
  const added=bars.length-previous.length;
  historyMore=result.hasMore===true&&added>0;
  historyLoading=false;historyError='';
  if(added&&viewRevision===request.viewRevision){
   if(request.intent.kind==='zoom'){count=Math.min(bars.length,request.intent.count);end=request.intent.futureShare?bars.length+Math.round(count*request.intent.futureShare):Math.max(count,end);}
   else end=Math.max(count,end-request.intent.step);
  }
  refreshChart();
 }
 function flushHistory(){if(pendingHistory&&!api.editing()){const pending=pendingHistory;applyHistory(pending.request,pending.result);}}
 async function requestHistory(intent,manual=false){
  if(!model||!bars.length||historyLoading||!historyMore||api.period!==model.period)return;
  if(!manual&&(historyError||Date.now()-lastHistoryRequest<800))return;
  const request={epoch:historyEpoch,key,instId:model.instId,period:model.period,environment:model.environment,before:bars[0].t,viewRevision,intent};
  historyLoading=true;historyError='';historyNotice='';lastHistoryRequest=Date.now();updateHistoryStatus();
  try{
   if(typeof api.onHistory!=='function')throw Error('历史行情暂不可用');
   const result=await api.onHistory({instId:request.instId,period:request.period,environment:request.environment,before:request.before});
   if(!requestIsCurrent(request))return;
   if(!result||result.instId!==request.instId||result.period!==request.period||result.environment!==request.environment||!Array.isArray(result.candles))throw Error('历史行情返回的产品或周期不一致');
   applyHistory(request,result);
  }catch(error){if(requestIsCurrent(request)){historyLoading=false;pendingHistory=null;historyError=error.message||'请求未完成';updateHistoryStatus();reportError('更早行情加载失败：'+historyError+'。点击「重试更早」可重试。');}}
 }

 function pointIndex(t){return ChartMath.indexAtTime(bars,t,api.period);}
 function timeAt(i){return ChartMath.timeAtIndex(bars,i,api.period);}
 function start(){return Math.max(0,end-count);}
 const xIndex=i=>ChartMath.indexX(i,start(),count,geometry);
 const xTime=t=>xIndex(pointIndex(t));
 const yPrice=p=>priceTop+(high-p)/(high-low)*(priceBottom-priceTop);
 function coords(e){const r=svg.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*1000,y:(e.clientY-r.top)/r.height*canvasHeight};}
 function point(e){const q=coords(e),index=ChartMath.indexAtX(q.x,start(),count,geometry),p=high-(q.y-priceTop)/(priceBottom-priceTop)*(high-low),b=bars[Math.round(index)];if(magnet&&b)return {t:b.t,p:[b.open,b.high,b.low,b.close].sort((a,c)=>Math.abs(a-p)-Math.abs(c-p))[0]};return {t:timeAt(index),p};}
 function syncDrawingControls(){
  const fixed=tool==='fib'||(tool==='select'&&shapes.some(s=>s.id===selected&&s.type==='fib'));
  for(const id of ['drawing-color','drawing-width']){$(id).disabled=fixed;$(id).title=fixed?'黄金分割按比例分色，实线与标签使用相同颜色':'调整手动画线样式';}
 }
 function syncHideUI(){
  const legacy=$('drawing-hide');if(legacy)legacy.textContent=hidden?'显示画线':'隐藏画线';
  document.querySelectorAll('[data-control="hide"]').forEach(b=>{
   b.setAttribute('aria-pressed',String(hidden));
   const tip=hidden?'显示所有画线':'隐藏所有画线';
   b.title=tip;b.setAttribute('aria-label',tip);if(b.dataset)b.dataset.tip=tip;
  });
 }
 function toggleAllDrawings(){hidden=!hidden;syncHideUI();syncQuickToolbar();render();if(model)studyStrip();}
 function toggleAllStudies(){
  const enabled=Object.entries(studyOptions).filter(([,o])=>o.enabled);
  if(!enabled.length)return;
  const anyVisible=enabled.some(([,o])=>!o.hidden);
  if(anyVisible){studiesHiddenSnapshot=enabled.filter(([,o])=>!o.hidden).map(([k])=>k);enabled.forEach(([,o])=>o.hidden=true);}
  else{const restore=studiesHiddenSnapshot?.filter(k=>studyOptions[k]?.enabled);if(restore?.length)restore.forEach(k=>studyOptions[k].hidden=false);else enabled.forEach(([,o])=>o.hidden=false);studiesHiddenSnapshot=null;}
  saveStudies();
 }
 function setTool(t){menuController?.close();if(['magnet','lock','hide','removeAll'].includes(t)){if(t==='magnet')magnet=!magnet;if(t==='lock')locked=!locked;if(t==='hide'){toggleAllDrawings();return;}if(t==='removeAll'){if(locked){reportError('请先解除画线锁定');return;}if(shapes.length&&window.confirm('删除当前品种、周期的全部画线？可以撤销。')){remember();shapes=shapes.filter(s=>s.locked);selected=null;persist();}}document.querySelectorAll('[data-control]').forEach(b=>b.setAttribute('aria-pressed',String(({magnet,lock:locked,hide:hidden})[b.dataset.control]||false)));render();list();return;}if(['select','dot','arrow','eraser'].includes(t)){cursorMode=t;tool='select';svg.style.cursor=t==='dot'?'none':t==='arrow'?'default':t==='eraser'?'not-allowed':'crosshair';}else{tool=t;cursorMode='select';}pathPoints=[];first=null;channelBase=null;syncDrawingControls();if(document.body){const g=toolGroupsConfig.find(g=>g.items.some(i=>i.id===t)),b=g&&document.querySelector('[data-group="'+g.id+'"] [data-tool]');if(b){b.dataset.tool=t;b.innerHTML=drawingDefinitions[t].icon;b.setAttribute('aria-label',names[t]);b.dataset.tip=names[t]+' · '+drawingDefinitions[t].shortcut;}}document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===t));$('chart-hint').textContent=t==='select'?'拖动图形或端点调整；拖动空白平移，向左拖可留出未来空白；滚轮缩放。':names[t]+'：'+(t==='channel'?'依次点击基线起点、终点，再点击第三点设置通道宽度。':(['horizontal','vertical','hray'].includes(t)?'点击一个位置。':'依次点击起点和终点；Esc 取消。斐波那契从波段起点画到终点，0 在终点，1 在起点。'));if(tool==='path')$('chart-hint').textContent='路径：依次点击添加顶点，Enter 完成，Esc 取消。';else if(drawingDefinitions[tool]?.anchors===3)$('chart-hint').textContent=names[tool]+'：点击基线起点、终点，再点第三个锚点。';if(['gannbox','gannsquare','gannfan','fibcircles','fibspiral','circle','rotated'].includes(t))$('chart-hint').textContent+=' 几何图形使用创建时固定的价格/柱比例；江恩扇以两锚点定义 1:1 方向。';render();flushHistory();}
 function indicators(){overlays=[];panels=[];bollBand=null;const c=bars.map(b=>b.close);for(const [k,o] of Object.entries(studyOptions)){if(!o.enabled||o.hidden)continue;const p=o.params,cs=o.colors,add=(name,values,i=0,extra={})=>overlays.push({name,values,color:cs[i%cs.length],width:o.width,opacity:.6,...extra});
 if(k==='ma'||k==='ema')p.forEach((n,i)=>{if(o.lineVisible[i]===false)return;add(k.toUpperCase()+' '+n,ChartMath[k==='ma'?'sma':'ema'](c,n),i,k==='ema'?{dash:[5,3],opacity:.6}:{opacity:.6});});
 if(k==='boll'){const b=ChartMath.boll(c,...p);bollBand=b;['upper','mid','lower'].forEach((v,i)=>add('BOLL '+v,b[v],i,{opacity:.55}));}
 if(k==='sar')add('SAR',ChartMath.sar(bars,...p),0,{dots:true,opacity:.6});
 if(k==='vwap')add('VWAP · UTC 日内',ChartMath.vwap(bars),0,{opacity:.6});
 if(k==='volume')panels.push({name:'VOL · '+(model.instId.endsWith('-SWAP')?'张':model.instId.split('-')[0]),type:k,reverse:o.reverseVolume,values:bars.map(b=>b.volume),averages:p.map(n=>ChartMath.sma(bars.map(b=>b.volume),n)),colors:cs});
 if(k==='atr')panels.push({name:'ATR '+p[0],type:k,values:ChartMath.atr(bars,...p),colors:cs});
 if(k==='rsi')panels.push({name:'RSI '+p.join('/'),type:k,values:ChartMath.rsi(c,...p),colors:cs});
 if(k==='macd')panels.push({name:'MACD '+p.join('/'),type:k,...ChartMath.macd(c,...p),colors:cs});
 if(k==='kdj'){const v=ChartMath.kdj(bars,...p);panels.push({name:'KDJ '+p.join('/'),type:k,...v,values:v.J,colors:cs});}
 }}
 function path(values,y,color,width=1,dash=null,opacity=null){let d='',was=false;for(let i=start();i<Math.min(end,bars.length);i++){const v=values[i];if(v==null||!Number.isFinite(v)){was=false;continue;}d+=(was?' L':' M')+xIndex(i).toFixed(2)+' '+y(v).toFixed(2);was=true;}return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width*unit}" ${opacity!=null?`stroke-opacity="${opacity}"`:''} stroke-linejoin="round" ${dash?`stroke-dasharray="${dash.map(n=>n*unit).join(' ')}"`:''}/>`;}
 // Fills stay behind candles; selection also checks their bounds below.
 function fibAt(q){
  return [...shapes].reverse().find(s=>{
   if(s.type!=='fib'||s.points.length<2)return false;
   const [a,b]=s.points,x1=xTime(a.t),x2=xTime(b.t),y1=yPrice(b.p),y2=yPrice(b.p+(a.p-b.p)*fibLevels.at(-1).r);
   return q.x>=Math.min(x1,x2)&&q.x<=(s.extendRight?plotRight:Math.max(x1,x2))&&q.y>=Math.min(y1,y2)&&q.y<=Math.max(y1,y2);
  });
 }
 function shapeBackdrop(s){
  if(s.type!=='fib'||s.points.length<2)return '';
  const [a,b]=s.points,left=Math.max(plotLeft,Math.min(xTime(a.t),xTime(b.t))),right=s.extendRight?plotRight:Math.min(plotRight,Math.max(xTime(a.t),xTime(b.t)));
  if(right<=left)return '';
  return fibLevels.slice(1).map((level,i)=>{const y1=yPrice(b.p+(a.p-b.p)*fibLevels[i].r),y2=yPrice(b.p+(a.p-b.p)*level.r);
   return `<rect x="${left}" y="${Math.min(y1,y2)}" width="${right-left}" height="${Math.abs(y2-y1)}" fill="${s.customColor?s.color:level.color}" fill-opacity=".045" pointer-events="none"/>`;
  }).join('');
 }
 function shapeMarkup(s,preview=false){const a=s.points[0],b=s.points[1]||a,x=xTime(a.t),y=yPrice(a.p),xx=xTime(b.t),yy=yPrice(b.p),color=s.color,weight=Math.min(6,Math.max(1,s.width||1.5)),active=preview||s.id===selected||s.id===hoveredShape,fibType=isFibLayer(s.type);let body='';
  if(s.type==='horizontal'||s.type==='hray')body=line(s.type==='hray'?x:plotLeft,y,plotRight,y,color,weight)+line(s.type==='hray'?x:plotLeft,y,plotRight,y,'transparent',12)+text(plotLeft+6*unit,y-5*unit,fmt(a.p),color,11);
  if(s.type==='vertical')body=line(x,priceTop,x,priceBottom,color,weight,'stroke-dasharray="5 4"')+line(x,priceTop,x,priceBottom,'transparent',12);
  if(s.type==='trend'||s.type==='ray'||s.type==='info'||s.type==='channel'){let tx=xx,ty=yy;if((s.type==='ray'||s.extendRight)&&Math.abs(xx-x)>0.01){tx=xx>x?plotRight:plotLeft;ty=y+(yy-y)*(tx-x)/(xx-x);}body=line(x,y,tx,ty,color,weight)+line(x,y,tx,ty,'transparent',14);}
  if(s.type==='info')body+=text((x+xx)/2,(y+yy)/2-10*unit,fmt(b.p-a.p)+' ('+fmt((b.p-a.p)/a.p*100)+'%) · '+Math.round((b.t-a.t)/3600000)+' 小时',color,11);
  if(s.type==='channel'&&s.points[2]){const q=s.points[2],offset=yPrice(q.p)-(y+(yy-y)*(xTime(q.t)-x)/(xx-x||1));body+=line(x,y+offset,xx,yy+offset,color,weight)+line(x,y+offset,xx,yy+offset,'transparent',14)+line(x,y+offset/2,xx,yy+offset/2,color,1,'stroke-dasharray="4 4" stroke-opacity=".65"');}
  if(s.type==='rect')body=`<rect x="${Math.min(x,xx)}" y="${Math.min(y,yy)}" width="${Math.abs(xx-x)}" height="${Math.abs(yy-y)}" fill="${color}" fill-opacity=".04" stroke="${color}" stroke-width="${weight*unit}"/>`;
  if(s.type==='fib'){
   const left=Math.max(plotLeft,Math.min(x,xx)),right=s.extendRight?plotRight:Math.min(plotRight,Math.max(x,xx)),labels=[],baseStroke=s.customWidth?Math.min(4,Math.max(1,s.width||1)):1;
   if(left<right)for(const {r,color:levelColor} of fibLevels){
    const fc=s.customColor?s.color:levelColor;const p=b.p+(a.p-b.p)*r,fy=yPrice(p),major=r===0||r===.5||r===.618||r===1;
    const stroke=active?Math.min(4,baseStroke+.25):baseStroke;
    const lineOp=active?'.82':(major?'.54':'.46');
    const dashAttr=!s.dashed&&!major?` stroke-dasharray="${3*unit} ${3*unit}"`:'';
    body+=line(left,fy,right,fy,fc,stroke,`stroke-opacity="${lineOp}"${dashAttr}`)+line(left,fy,right,fy,'transparent',10);
    if(fy>=priceTop&&fy<=priceBottom)labels.push({fy,r,fc,label:r.toString()+' ('+fmt(p)+')'});
   }
   labels.sort((u,v)=>u.fy-v.fy);const minStep=14*unit;let last=priceTop+11*unit;
   labels.forEach(l=>{l.ly=Math.max(l.fy-3*unit,last);last=l.ly+minStep;});
   if(labels.length&&labels.at(-1).ly>priceBottom-3*unit){let bottom=priceBottom-3*unit;for(let i=labels.length-1;i>=0;i--){labels[i].ly=Math.min(labels[i].ly,bottom);bottom=labels[i].ly-minStep;}}
   const labelRight=Math.min(plotRight-4*unit,right-4*unit);
   labels.forEach(l=>{const width=(l.label.length*6.4+10)*unit,rx=Math.max(plotLeft+width+4*unit,labelRight),lx=rx-width;
    if(Math.abs(l.ly-(l.fy-3*unit))>unit)body+=line(right,l.fy,rx,l.ly-3*unit,'#637285',.7,'stroke-opacity=".3"');
    body+=`<rect x="${lx}" y="${l.ly-10.5*unit}" width="${width}" height="${14*unit}" rx="${2*unit}" fill="#111317" fill-opacity="${active?'.78':'.5'}"/>`+text(rx-5*unit,l.ly,l.label,l.fc,11,`text-anchor="end" fill-opacity="${active?'.95':'.72'}" class="fib-label"`);
   });
   if(active)body+=line(x,y,xx,yy,'#8291a3',1,`stroke-opacity=".55" stroke-dasharray="${4*unit} ${6*unit}"`);
  }
  const ratios=[0,.236,.382,.5,.618,.786,1,1.272,1.618],at=(px,py)=>({t:timeAt(px),p:py}),ai=pointIndex(a.t),bi=pointIndex(b.t),dx=bi-ai,dp=b.p-a.p,scale=s.scale||Math.abs(dp/(dx||1))||1;
  const seg=(a,b,w=weight)=>line(xTime(a.t),yPrice(a.p),xTime(b.t),yPrice(b.p),color,w);
  const polygon=pts=>`<polygon points="${pts.map(p=>xTime(p.t)+','+yPrice(p.p)).join(' ')}" fill="${color}" fill-opacity=".045" stroke="${color}" stroke-width="${weight*unit}"/>`;
  if(s.type==='extended'){if(Math.abs(xx-x)<.001)body=line(x,priceTop,x,priceBottom,color,weight);else body=line(plotLeft,y+(yy-y)*(plotLeft-x)/(xx-x),plotRight,y+(yy-y)*(plotRight-x)/(xx-x),color,weight);}
  if(s.type==='cross')body=line(plotLeft,y,plotRight,y,color,weight)+line(x,priceTop,x,priceBottom,color,weight);
  if(s.type==='fibext'&&s.points[2]){const c=s.points[2],fw=s.customWidth?weight:1,fo=active?'.82':'.5';ratios.forEach(r=>{const py=c.p+dp*r,cy=yPrice(py);body+=line(xTime(c.t),cy,plotRight,cy,color,fw,`stroke-opacity="${fo}" stroke-dasharray="${3*unit} ${3*unit}"`)+line(xTime(c.t),cy,plotRight,cy,'transparent',10)+text(plotRight-4*unit,cy-3*unit,r+' ('+fmt(py)+')',color,11,`text-anchor="end" fill-opacity="${active?'.95':'.72'}" class="fib-label"`);});}
  if(s.type==='fibchannel'&&s.points[2]){const c=s.points[2],offset=c.p-(a.p+dp*(pointIndex(c.t)-ai)/(dx||1));ratios.forEach(r=>{body+=seg(at(ai,a.p+offset*r),at(bi,b.p+offset*r),1)+text(xx, yPrice(b.p+offset*r),r,color,11,'fill-opacity=".72"');});}
  if(s.type==='fibtime')[0,1,2,3,5,8,13,21,34].forEach(r=>{const tx=xIndex(ai+dx*r);body+=line(tx,priceTop,tx,priceBottom,color,1,'stroke-opacity=".5"')+text(tx+4*unit,priceTop+14*unit,r,color,11,'fill-opacity=".72"');});
  if(s.type==='fibfan'||s.type==='gannfan'){const rr=s.type==='fibfan'?[.382,.5,.618,.786,1]:[.125,.25,.333,.5,1,2,3,4,8];rr.forEach(r=>{const edge=dx<0?plotLeft:plotRight,slope=dp/(dx||1)*r,targetIndex=ChartMath.indexAtX(edge,start(),count,geometry);body+=seg(a,at(targetIndex,a.p+slope*(targetIndex-ai)),1)+text(xx,yPrice(a.p+dp*r),s.type==='gannfan'?r+':1':r,color,11,'fill-opacity=".72"');});}
  if(['circle','fibcircles','fibspiral'].includes(s.type)){const radius=Math.hypot(dx,dp/scale),angle=Math.atan2(dp/scale,dx),rs=s.type==='fibcircles'?[.382,.618,1,1.618,2.618]:[1];
   if(s.type==='fibspiral'){const pts=[];for(let i=0;i<=240;i++){const theta=i/240*Math.PI*4-Math.PI*2,r=radius*Math.pow(1.61803398875,theta/(Math.PI/2));pts.push(at(ai+r*Math.cos(theta+angle),a.p+scale*r*Math.sin(theta+angle)));}body=`<path d="${pts.map((p,i)=>(i?'L':'M')+xTime(p.t)+','+yPrice(p.p)).join(' ')}" fill="none" stroke="${color}" stroke-width="${(s.type==='fibspiral'?1:weight)*unit}" stroke-opacity=".55"/>`;}
   else rs.forEach(r=>{body+=`<ellipse cx="${x}" cy="${y}" rx="${Math.abs(xIndex(ai+radius*r)-x)}" ry="${Math.abs(yPrice(a.p+radius*r*scale)-y)}" fill="none" stroke="${color}" stroke-width="${(s.type==='fibcircles'?1:weight)*unit}" ${s.type==='fibcircles'?'stroke-opacity=".55"':''}/>`;});}
  if(s.type==='ellipse')body=`<ellipse cx="${(x+xx)/2}" cy="${(y+yy)/2}" rx="${Math.abs(xx-x)/2}" ry="${Math.abs(yy-y)/2}" fill="${color}" fill-opacity=".04" stroke="${color}" stroke-width="${weight*unit}"/>`;
  if(s.type==='rotated'&&s.points[2]){const c=s.points[2],vx=dx,vy=dp/scale,wx=pointIndex(c.t)-ai,wy=(c.p-a.p)/scale,projection=(wx*(-vy)+wy*vx)/(vx*vx+vy*vy||1),ox=-vy*projection,oy=vx*projection*scale;body=polygon([a,b,at(bi+ox,b.p+oy),at(ai+ox,a.p+oy)]);}
  if(s.type==='gannbox'||s.type==='gannsquare'){const final=s.type==='gannsquare'?at(bi,a.p+Math.sign(dp||1)*Math.abs(dx)*scale):b;body=polygon([a,at(bi,a.p),final,at(ai,final.p)]);[.25,.5,.75].forEach(r=>{body+=seg(at(ai+dx*r,a.p),at(ai+dx*r,final.p),1)+seg(at(ai,a.p+(final.p-a.p)*r),at(bi,a.p+(final.p-a.p)*r),1);});body+=seg(a,final,1)+seg(at(ai,final.p),at(bi,a.p),1);}
  if(s.type==='path')body=`<path d="${s.points.map((p,i)=>(i?'L':'M')+xTime(p.t)+','+yPrice(p.p)).join(' ')}" fill="none" stroke="${color}" stroke-width="${weight*unit}"/>`;
  if(s.type==='priceRange'||s.type==='ruler'){body=polygon([a,at(bi,a.p),b,at(ai,b.p)])+text(Math.min(x,xx)+8*unit,Math.min(y,yy)+20*unit,fmt(dp)+' ('+fmt(dp/(a.p||1)*100)+'%)'+(s.type==='ruler'?' · '+Math.round(Math.abs(dx))+' 根 / '+fmt(Math.abs(b.t-a.t)/3600000)+' 小时':''),color,11);}
  if(s.type==='text'||s.type==='callout'){const tx=s.type==='text'?x:xx,ty=s.type==='text'?y:yy,label=String(s.text||'标注');if(s.type==='callout')body=seg(a,b)+`<rect x="${tx-5*unit}" y="${ty-18*unit}" width="${Math.min(500,label.length*14+12)*unit}" height="${25*unit}" rx="${4*unit}" fill="#182332" stroke="${color}"/>`;body+=text(tx,ty,label,color,13);}
  if(s.text&&!['text','callout'].includes(s.type))body+=text(x+8*unit,y-10*unit,s.text,color,11);
  const groupOpacity=fibType?'':`opacity="${active?'1':'.85'}"`;
  return `<g ${preview?'pointer-events="none"':`data-shape="${s.id}"`} class="drawing-shape ${fibType?'drawing-fib':'drawing-line'} ${s.id===selected?'is-selected':''} ${s.id===selected||s.id===hoveredShape?'drawing-highlight':''}" ${groupOpacity} stroke-dasharray="${s.dashed?'7 5':'none'}" >${body}</g>`;
 }
 function rrectPath(ctx,x,y,w,h,r){
  const rr=Math.min(r,w/2,h/2);
  ctx.beginPath();
  ctx.moveTo(x+rr,y);ctx.lineTo(x+w-rr,y);ctx.quadraticCurveTo(x+w,y,x+w,y+rr);
  ctx.lineTo(x+w,y+h-rr);ctx.quadraticCurveTo(x+w,y+h,x+w-rr,y+h);
  ctx.lineTo(x+rr,y+h);ctx.quadraticCurveTo(x,y+h,x,y+h-rr);
  ctx.lineTo(x,y+rr);ctx.quadraticCurveTo(x,y,x+rr,y);
  ctx.closePath();
 }
 function cFont(size){return `${(size*unit).toFixed(2)}px -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif`;}
 function drawSeriesCanvas(ctx,values,yFn,color,width=1,dash=null,opacity=1){
  const s0=start(),s1=Math.min(end,bars.length);
  ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width*unit;ctx.globalAlpha=opacity;ctx.lineJoin='round';
  if(dash)ctx.setLineDash(dash.map(n=>n*unit));
  ctx.beginPath();
  let was=false;
  for(let i=s0;i<s1;i++){const v=values[i];if(v==null||!Number.isFinite(v)){was=false;continue;}const x=xIndex(i),y=yFn(v);if(was)ctx.lineTo(x,y);else ctx.moveTo(x,y);was=true;}
  ctx.stroke();ctx.restore();
 }
 function drawShapeBackdropCanvas(ctx,s){
  if(s.type!=='fib'||s.points.length<2)return;
  const [a,b]=s.points,left=Math.max(plotLeft,Math.min(xTime(a.t),xTime(b.t))),right=s.extendRight?plotRight:Math.min(plotRight,Math.max(xTime(a.t),xTime(b.t)));
  if(right<=left)return;
  ctx.save();ctx.globalAlpha=.045;
  for(let i=0;i<fibLevels.length-1;i++){
   const y1=yPrice(b.p+(a.p-b.p)*fibLevels[i].r),y2=yPrice(b.p+(a.p-b.p)*fibLevels[i+1].r);
   ctx.fillStyle=s.customColor?s.color:fibLevels[i+1].color;
   ctx.fillRect(left,Math.min(y1,y2),right-left,Math.abs(y2-y1));
  }
  ctx.restore();
 }
 function drawShapeCanvas(ctx,s,preview=false){
  const a=s.points[0],b=s.points[1]||a,x=xTime(a.t),y=yPrice(a.p),xx=xTime(b.t),yy=yPrice(b.p);
  const color=s.color,weight=Math.min(6,Math.max(1,s.width||1.5)),active=preview||s.id===selected||s.id===hoveredShape,fibType=isFibLayer(s.type);
  const seg=(p1,p2,w=weight,col=color,op=1,dash=null)=>{ctx.save();ctx.strokeStyle=col;ctx.lineWidth=w*unit;ctx.globalAlpha*=op;if(dash)ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(xTime(p1.t),yPrice(p1.p));ctx.lineTo(xTime(p2.t),yPrice(p2.p));ctx.stroke();ctx.restore();};
  const segXY=(x1,y1,x2,y2,w=weight,col=color,op=1,dash=null)=>{ctx.save();ctx.strokeStyle=col;ctx.lineWidth=w*unit;ctx.globalAlpha*=op;if(dash)ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.restore();};
  const txt=(tx,ty,str,col=color,sz=11,align='left',op=1)=>{ctx.save();ctx.fillStyle=col;ctx.globalAlpha*=op;ctx.font=cFont(sz);ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.fillText(String(str),tx,ty);ctx.restore();};
  const poly=(pts,fillOp=.045)=>{if(!pts.length)return;ctx.save();ctx.beginPath();pts.forEach((p,i)=>{const px=xTime(p.t),py=yPrice(p.p);if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);});ctx.closePath();ctx.fillStyle=color;const baseA=ctx.globalAlpha;ctx.globalAlpha=baseA*fillOp;ctx.fill();ctx.globalAlpha=baseA;ctx.strokeStyle=color;ctx.lineWidth=weight*unit;ctx.stroke();ctx.restore();};
  ctx.save();
  if(!fibType)ctx.globalAlpha=active?1:.85;
  if(s.dashed)ctx.setLineDash([7*unit,5*unit]);
  if(active&&!preview){ctx.shadowColor='rgba(255,255,255,0.45)';ctx.shadowBlur=3*unit;}
  if(s.type==='horizontal'||s.type==='hray'){segXY(s.type==='hray'?x:plotLeft,y,plotRight,y);txt(plotLeft+6*unit,y-5*unit,fmt(a.p),color,11);}
  if(s.type==='vertical'){segXY(x,priceTop,x,priceBottom,weight,color,1,[5*unit,4*unit]);}
  if(s.type==='trend'||s.type==='ray'||s.type==='info'||s.type==='channel'){
   let tx=xx,ty=yy;
   if((s.type==='ray'||s.extendRight)&&Math.abs(xx-x)>0.01){tx=xx>x?plotRight:plotLeft;ty=y+(yy-y)*(tx-x)/(xx-x);}
   segXY(x,y,tx,ty);
  }
  if(s.type==='info')txt((x+xx)/2,(y+yy)/2-10*unit,fmt(b.p-a.p)+' ('+fmt((b.p-a.p)/a.p*100)+'%) · '+Math.round((b.t-a.t)/3600000)+' 小时',color,11);
  if(s.type==='channel'&&s.points[2]){const q=s.points[2],offset=yPrice(q.p)-(y+(yy-y)*(xTime(q.t)-x)/(xx-x||1));segXY(x,y+offset,xx,yy+offset);segXY(x,y+offset/2,xx,yy+offset/2,1,color,.65,[4*unit,4*unit]);}
  if(s.type==='rect'){ctx.save();const rx=Math.min(x,xx),ry=Math.min(y,yy),rw=Math.abs(xx-x),rh=Math.abs(yy-y);const baseA=ctx.globalAlpha;ctx.fillStyle=color;ctx.globalAlpha=baseA*.04;ctx.fillRect(rx,ry,rw,rh);ctx.globalAlpha=baseA;ctx.strokeStyle=color;ctx.lineWidth=weight*unit;ctx.strokeRect(rx,ry,rw,rh);ctx.restore();}
  if(s.type==='fib'){
   const left=Math.max(plotLeft,Math.min(x,xx)),right=s.extendRight?plotRight:Math.min(plotRight,Math.max(x,xx)),labels=[],baseStroke=s.customWidth?Math.min(4,Math.max(1,s.width||1)):1;
   if(left<right)for(const {r,color:levelColor} of fibLevels){
    const fc=s.customColor?s.color:levelColor,p=b.p+(a.p-b.p)*r,fy=yPrice(p),major=r===0||r===.5||r===.618||r===1;
    const stroke=active?Math.min(4,baseStroke+.25):baseStroke,lineOp=active?.82:(major?.54:.46);
    segXY(left,fy,right,fy,stroke,fc,lineOp,!s.dashed&&!major?[3*unit,3*unit]:null);
    if(fy>=priceTop&&fy<=priceBottom)labels.push({fy,r,fc,label:r.toString()+' ('+fmt(p)+')'});
   }
   labels.sort((u,v)=>u.fy-v.fy);const minStep=14*unit;let last=priceTop+11*unit;
   labels.forEach(l=>{l.ly=Math.max(l.fy-3*unit,last);last=l.ly+minStep;});
   if(labels.length&&labels.at(-1).ly>priceBottom-3*unit){let bottom=priceBottom-3*unit;for(let i=labels.length-1;i>=0;i--){labels[i].ly=Math.min(labels[i].ly,bottom);bottom=labels[i].ly-minStep;}}
   const labelRight=Math.min(plotRight-4*unit,right-4*unit);
   labels.forEach(l=>{const width=(l.label.length*6.4+10)*unit,rx=Math.max(plotLeft+width+4*unit,labelRight),lx=rx-width;
    if(Math.abs(l.ly-(l.fy-3*unit))>unit)segXY(right,l.fy,rx,l.ly-3*unit,.7,'#637285',.3);
    ctx.save();ctx.shadowBlur=0;rrectPath(ctx,lx,l.ly-10.5*unit,width,14*unit,2*unit);ctx.fillStyle='#111317';ctx.globalAlpha=active?.78:.5;ctx.fill();ctx.restore();
    txt(rx-5*unit,l.ly,l.label,l.fc,11,'right',active?.95:.72);
   });
   if(active)segXY(x,y,xx,yy,1,'#8291a3',.55,[4*unit,6*unit]);
  }
  const ratios=[0,.236,.382,.5,.618,.786,1,1.272,1.618],at=(px,py)=>({t:timeAt(px),p:py}),ai=pointIndex(a.t),bi=pointIndex(b.t),dx=bi-ai,dp=b.p-a.p,scale=s.scale||Math.abs(dp/(dx||1))||1;
  if(s.type==='extended'){if(Math.abs(xx-x)<.001)segXY(x,priceTop,x,priceBottom);else segXY(plotLeft,y+(yy-y)*(plotLeft-x)/(xx-x),plotRight,y+(yy-y)*(plotRight-x)/(xx-x));}
  if(s.type==='cross'){segXY(plotLeft,y,plotRight,y);segXY(x,priceTop,x,priceBottom);}
  if(s.type==='fibext'&&s.points[2]){const c=s.points[2],fw=s.customWidth?weight:1,fo=active?.82:.5;ratios.forEach(r=>{const py=c.p+dp*r,cy=yPrice(py);segXY(xTime(c.t),cy,plotRight,cy,fw,color,fo,[3*unit,3*unit]);txt(plotRight-4*unit,cy-3*unit,r+' ('+fmt(py)+')',color,11,'right',active?.95:.72);});}
  if(s.type==='fibchannel'&&s.points[2]){const c=s.points[2],offset=c.p-(a.p+dp*(pointIndex(c.t)-ai)/(dx||1));ratios.forEach(r=>{seg(at(ai,a.p+offset*r),at(bi,b.p+offset*r),1);txt(xx,yPrice(b.p+offset*r),r,color,11,'left',.72);});}
  if(s.type==='fibtime')[0,1,2,3,5,8,13,21,34].forEach(r=>{const tx=xIndex(ai+dx*r);segXY(tx,priceTop,tx,priceBottom,1,color,.5);txt(tx+4*unit,priceTop+14*unit,r,color,11,'left',.72);});
  if(s.type==='fibfan'||s.type==='gannfan'){const rr=s.type==='fibfan'?[.382,.5,.618,.786,1]:[.125,.25,.333,.5,1,2,3,4,8];rr.forEach(r=>{const edge=dx<0?plotLeft:plotRight,slope=dp/(dx||1)*r,targetIndex=ChartMath.indexAtX(edge,start(),count,geometry);seg(a,at(targetIndex,a.p+slope*(targetIndex-ai)),1);txt(xx,yPrice(a.p+dp*r),s.type==='gannfan'?r+':1':r,color,11,'left',.72);});}
  if(['circle','fibcircles','fibspiral'].includes(s.type)){const radius=Math.hypot(dx,dp/scale),angle=Math.atan2(dp/scale,dx),rs=s.type==='fibcircles'?[.382,.618,1,1.618,2.618]:[1];
   if(s.type==='fibspiral'){ctx.save();ctx.strokeStyle=color;ctx.lineWidth=1*unit;ctx.globalAlpha*=.55;ctx.beginPath();for(let i=0;i<=240;i++){const theta=i/240*Math.PI*4-Math.PI*2,r=radius*Math.pow(1.61803398875,theta/(Math.PI/2)),px=xTime(timeAt(ai+r*Math.cos(theta+angle))),py=yPrice(a.p+scale*r*Math.sin(theta+angle));if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);}ctx.stroke();ctx.restore();}
   else rs.forEach(r=>{const rx=Math.abs(xIndex(ai+radius*r)-x),ry=Math.abs(yPrice(a.p+radius*r*scale)-y);if(rx>0&&ry>0){ctx.save();ctx.strokeStyle=color;ctx.lineWidth=(s.type==='fibcircles'?1:weight)*unit;if(s.type==='fibcircles')ctx.globalAlpha*=.55;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.stroke();ctx.restore();}});
  }
  if(s.type==='ellipse'){const rx=Math.abs(xx-x)/2,ry=Math.abs(yy-y)/2;if(rx>0&&ry>0){ctx.save();ctx.beginPath();ctx.ellipse((x+xx)/2,(y+yy)/2,rx,ry,0,0,Math.PI*2);const baseA=ctx.globalAlpha;ctx.fillStyle=color;ctx.globalAlpha=baseA*.04;ctx.fill();ctx.globalAlpha=baseA;ctx.strokeStyle=color;ctx.lineWidth=weight*unit;ctx.stroke();ctx.restore();}}
  if(s.type==='rotated'&&s.points[2]){const c=s.points[2],vx=dx,vy=dp/scale,wx=pointIndex(c.t)-ai,wy=(c.p-a.p)/scale,projection=(wx*(-vy)+wy*vx)/(vx*vx+vy*vy||1),ox=-vy*projection,oy=vx*projection*scale;poly([a,b,at(bi+ox,b.p+oy),at(ai+ox,a.p+oy)]);}
  if(s.type==='gannbox'||s.type==='gannsquare'){const final=s.type==='gannsquare'?at(bi,a.p+Math.sign(dp||1)*Math.abs(dx)*scale):b;poly([a,at(bi,a.p),final,at(ai,final.p)]);[.25,.5,.75].forEach(r=>{seg(at(ai+dx*r,a.p),at(ai+dx*r,final.p),1);seg(at(ai,a.p+(final.p-a.p)*r),at(bi,a.p+(final.p-a.p)*r),1);});seg(a,final,1);seg(at(ai,final.p),at(bi,a.p),1);}
  if(s.type==='path'&&s.points.length>1){ctx.save();ctx.strokeStyle=color;ctx.lineWidth=weight*unit;ctx.beginPath();s.points.forEach((p,i)=>{const px=xTime(p.t),py=yPrice(p.p);if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);});ctx.stroke();ctx.restore();}
  if(s.type==='priceRange'||s.type==='ruler'){poly([a,at(bi,a.p),b,at(ai,b.p)]);txt(Math.min(x,xx)+8*unit,Math.min(y,yy)+20*unit,fmt(dp)+' ('+fmt(dp/(a.p||1)*100)+'%)'+(s.type==='ruler'?' · '+Math.round(Math.abs(dx))+' 根 / '+fmt(Math.abs(b.t-a.t)/3600000)+' 小时':''),color,11);}
  if(s.type==='text'||s.type==='callout'){const tx=s.type==='text'?x:xx,ty=s.type==='text'?y:yy,label=String(s.text||'标注');if(s.type==='callout'){seg(a,b);ctx.save();rrectPath(ctx,tx-5*unit,ty-18*unit,Math.min(500,label.length*14+12)*unit,25*unit,4*unit);ctx.fillStyle='#182332';ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=1*unit;ctx.stroke();ctx.restore();}txt(tx,ty,label,color,13);}
  if(s.text&&!['text','callout'].includes(s.type))txt(x+8*unit,y-10*unit,s.text,color,11);
  ctx.restore();
 }
 function shapeHitMarkup(s){
  // Invisible lightweight SVG hit target so pointerdown/hover/drag stay identical to SVG mode.
  const a=s.points[0],b=s.points[1]||a,x=xTime(a.t),y=yPrice(a.p),xx=xTime(b.t),yy=yPrice(b.p);
  let body='';
  if(s.type==='horizontal'||s.type==='hray')body=line(s.type==='hray'?x:plotLeft,y,plotRight,y,'transparent',12);
  else if(s.type==='vertical')body=line(x,priceTop,x,priceBottom,'transparent',12);
  else if(s.type==='trend'||s.type==='ray'||s.type==='info'||s.type==='channel'){
   let tx=xx,ty=yy;if((s.type==='ray'||s.extendRight)&&Math.abs(xx-x)>0.01){tx=xx>x?plotRight:plotLeft;ty=y+(yy-y)*(tx-x)/(xx-x);}
   body=line(x,y,tx,ty,'transparent',14);
   if(s.type==='channel'&&s.points[2]){const q=s.points[2],offset=yPrice(q.p)-(y+(yy-y)*(xTime(q.t)-x)/(xx-x||1));body+=line(x,y+offset,xx,yy+offset,'transparent',14);}
  }else if(s.type==='fib'){
   const left=Math.max(plotLeft,Math.min(x,xx)),right=s.extendRight?plotRight:Math.min(plotRight,Math.max(x,xx));
   if(left<right)for(const {r} of fibLevels){const fy=yPrice(b.p+(a.p-b.p)*r);body+=line(left,fy,right,fy,'transparent',10);}
  }else if(s.type==='rect'||s.type==='priceRange'||s.type==='ruler'||s.type==='gannbox'||s.type==='gannsquare'){
   body=`<rect x="${Math.min(x,xx)}" y="${Math.min(y,yy)}" width="${Math.max(8*unit,Math.abs(xx-x))}" height="${Math.max(8*unit,Math.abs(yy-y))}" fill="transparent" stroke="transparent" stroke-width="${10*unit}"/>`;
  }else if(s.type==='path'){
   body=`<path d="${s.points.map((p,i)=>(i?'L':'M')+xTime(p.t)+','+yPrice(p.p)).join(' ')}" fill="none" stroke="transparent" stroke-width="${14*unit}"/>`;
  }else if(s.type==='text'||s.type==='callout'){
   const tx=s.type==='text'?x:xx,ty=s.type==='text'?y:yy,label=String(s.text||'标注');
   body=`<rect x="${tx-6*unit}" y="${ty-20*unit}" width="${Math.max(40,Math.min(500,label.length*14+14))*unit}" height="${28*unit}" fill="transparent"/>`;
  }else if(s.type==='extended'){
   body=Math.abs(xx-x)<.001?line(x,priceTop,x,priceBottom,'transparent',14):line(plotLeft,y+(yy-y)*(plotLeft-x)/(xx-x),plotRight,y+(yy-y)*(plotRight-x)/(xx-x),'transparent',14);
  }else if(s.type==='cross'){
   body=line(plotLeft,y,plotRight,y,'transparent',12)+line(x,priceTop,x,priceBottom,'transparent',12);
  }else{
   body=line(x,y,xx,yy,'transparent',16);
  }
  return `<g data-shape="${s.id}">${body}</g>`;
 }
 function renderCanvas(ctx,cw,ch){
  const dpr=Math.min((typeof window!=='undefined'&&Number(window.devicePixelRatio))||1,3);
  const tw=Math.max(1,Math.round(cw*dpr)),th=Math.max(1,Math.round(ch*dpr));
  if(canvas.width!==tw)canvas.width=tw;
  if(canvas.height!==th)canvas.height=th;
  ctx.setTransform(tw/1000,0,0,th/canvasHeight,0,0);
  // 1. Background
  ctx.fillStyle='#111317';ctx.fillRect(0,0,1000,canvasHeight);
  // 2. Grid & Axes (batched)
  ctx.save();
  ctx.strokeStyle='#8b9bb4';ctx.lineWidth=1*unit;ctx.globalAlpha=.07;ctx.beginPath();
  for(let i=0;i<6;i++){const y=priceTop+i*(priceBottom-priceTop)/5;ctx.moveTo(plotLeft,y);ctx.lineTo(plotRight,y);}
  ctx.stroke();
  ctx.globalAlpha=.055;ctx.beginPath();
  const tickXs=[];
  let previousTick=null;
  for(let i=0;i<geometry.tickCount;i++){
   const index=start()+Math.round((count-1)*i/(geometry.tickCount-1)),x=xIndex(index),t=timeAt(index),label=ChartMath.timeAxisLabel(t,api.period,previousTick);
   tickXs.push({x,label});ctx.moveTo(x,priceTop);ctx.lineTo(x,geometry.gridBottom);previousTick=t;
  }
  ctx.stroke();
  ctx.globalAlpha=1;ctx.fillStyle='#8c98aa';ctx.font=cFont(12);ctx.textAlign='left';ctx.textBaseline='alphabetic';
  for(let i=0;i<6;i++){const y=priceTop+i*(priceBottom-priceTop)/5,p=high-i*(high-low)/5;ctx.fillText(fmt(p),axisX,y+4*unit);}
  for(const tk of tickXs){const lw=tk.label.length*7.3*unit;ctx.fillText(tk.label,Math.max(plotLeft,Math.min(tk.x-lw/2,plotRight-lw)),geometry.axisY);}
  ctx.restore();
  // 3. Future Space
  if(end>bars.length){
   const boundary=xIndex(bars.length-.5);
   ctx.save();ctx.strokeStyle='#6b7c93';ctx.lineWidth=1*unit;ctx.globalAlpha=.28;ctx.setLineDash([4*unit,6*unit]);
   ctx.beginPath();ctx.moveTo(boundary,priceTop);ctx.lineTo(boundary,geometry.gridBottom);ctx.stroke();
   if(plotRight-boundary>130*unit){ctx.setLineDash([]);ctx.globalAlpha=1;ctx.fillStyle='#7b8b9e';ctx.font=cFont(11);ctx.fillText('未来时间 · 可画线',boundary+10*unit,priceTop+16*unit);}
   ctx.restore();
  }
  const visStart=start(),visEnd=Math.min(end,bars.length),w=ChartMath.candleWidth(count,geometry),cUp=upHex(),cDown=downHex();
  const latest=bars.at(-1),close=Number(model.ticker?.last)>0?Number(model.ticker.last):latest.close,closeColor=close>=latest.open?cUp:cDown,closeVisible=close>=low&&close<=high;
  // Clipped main price plot: Fib -> Indicators -> User Drawings -> K-lines -> Preview -> Handles
  ctx.save();
  ctx.beginPath();ctx.rect(plotLeft,priceTop-6*unit,plotWidth,priceBottom-priceTop+12*unit);ctx.clip();
  // 4. Fibonacci Layer
  if(!hidden){for(const s of shapes)if(isFibLayer(s.type))drawShapeBackdropCanvas(ctx,s);for(const s of shapes)if(isFibLayer(s.type))drawShapeCanvas(ctx,s);}
  if(first&&hover&&isFibLayer(tool))drawShapeBackdropCanvas(ctx,{type:tool,points:[first,hover]});
  // 5. Indicators Layer
  if(studyOptions.boll.enabled&&!studyOptions.boll.hidden&&bollBand){
   const b=bollBand,pts=[];for(let i=visStart;i<visEnd;i++)if(b.upper[i]!=null)pts.push([i,b.upper[i],b.lower[i]]);
   if(pts.length){
    ctx.save();ctx.fillStyle=studyOptions.boll.colors[0];ctx.globalAlpha=.05;ctx.beginPath();
    pts.forEach((p,idx)=>{const px=xIndex(p[0]),py=yPrice(p[1]);if(idx)ctx.lineTo(px,py);else ctx.moveTo(px,py);});
    for(let idx=pts.length-1;idx>=0;idx--)ctx.lineTo(xIndex(pts[idx][0]),yPrice(pts[idx][2]));
    ctx.closePath();ctx.fill();ctx.restore();
   }
  }
  for(const o of overlays){
   if(o.dots){
    ctx.save();ctx.fillStyle=o.color;ctx.globalAlpha=o.opacity??.6;
    for(let i=visStart;i<visEnd;i++){if(o.values[i]!=null){ctx.beginPath();ctx.arc(xIndex(i),yPrice(o.values[i]),1.6*unit,0,Math.PI*2);ctx.fill();}}
    ctx.restore();
   }else drawSeriesCanvas(ctx,o.values,yPrice,o.color,o.width,o.dash,o.opacity??.6);
  }
  // 6. User Drawings (non-Fib)
  if(!hidden)for(const s of shapes)if(!isFibLayer(s.type))drawShapeCanvas(ctx,s);
  // 7. K-line Candles (batched by color -> < 0.3ms for 600 bars!)
  ctx.save();
  ctx.lineWidth=1*unit;
  // Wicks: up then down
  for(const [col,wantUp] of [[cUp,true],[cDown,false]]){
   ctx.strokeStyle=col;ctx.beginPath();
   for(let i=visStart;i<visEnd;i++){const b=bars[i];if((b.close>=b.open)!==wantUp)continue;const x=xIndex(i);ctx.moveTo(x,yPrice(b.high));ctx.lineTo(x,yPrice(b.low));}
   ctx.stroke();
  }
  // Bodies: confirmed up/down batched, unconfirmed at 0.85 alpha
  const halfW=w/2;
  for(const [col,wantUp] of [[cUp,true],[cDown,false]]){
   ctx.fillStyle=col;ctx.globalAlpha=1;
   for(let i=visStart;i<visEnd;i++){
    const b=bars[i];if((b.close>=b.open)!==wantUp||!b.confirmed)continue;
    const x=xIndex(i),yo=yPrice(b.open),yc=yPrice(b.close);
    ctx.fillRect(x-halfW,Math.min(yo,yc),w,Math.max(unit,Math.abs(yo-yc)));
   }
   ctx.globalAlpha=.85;
   for(let i=visStart;i<visEnd;i++){
    const b=bars[i];if((b.close>=b.open)!==wantUp||b.confirmed)continue;
    const x=xIndex(i),yo=yPrice(b.open),yc=yPrice(b.close);
    ctx.fillRect(x-halfW,Math.min(yo,yc),w,Math.max(unit,Math.abs(yo-yc)));
   }
  }
  if(closeVisible){
   ctx.strokeStyle=closeColor;ctx.globalAlpha=.55;ctx.setLineDash([4*unit,4*unit]);ctx.beginPath();
   const cy=yPrice(close);ctx.moveTo(plotLeft,cy);ctx.lineTo(plotRight,cy);ctx.stroke();
  }
  ctx.restore();
  // 8. Active drawing preview & selected handles
  if(first&&hover)drawShapeCanvas(ctx,{type:tool,points:tool==='path'?[...pathPoints,hover]:channelBase?[...channelBase,hover]:[first,hover],color:$('drawing-color').value,width:tool==='fib'?1:(Number($('drawing-width').value)||1.5)},true);
  if(!hidden&&selected&&!locked){
   const activeShape=shapes.find(s=>s.id===selected&&!s.locked);
   if(activeShape){
    const handleColor=activeShape.type==='fib'&&!activeShape.customColor?'#9aa8bc':activeShape.color;
    ctx.save();ctx.fillStyle='#131e2b';ctx.strokeStyle=handleColor;ctx.lineWidth=1.8*unit;
    for(const pt of activeShape.points){ctx.beginPath();ctx.arc(xTime(pt.t),yPrice(pt.p),5.5*unit,0,Math.PI*2);ctx.fill();ctx.stroke();}
    ctx.restore();
   }
  }
  ctx.restore(); // end price clip
  // 9. Right-axis Last Price pill
  if(closeVisible){
   ctx.save();rrectPath(ctx,plotRight,yPrice(close)-11*unit,84*unit,22*unit,2*unit);ctx.fillStyle=closeColor;ctx.fill();
   ctx.fillStyle='#081417';ctx.font=cFont(13);ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillText(fmt(close),axisX,yPrice(close)+4.5*unit);ctx.restore();
  }
  // 10. Sub-panels (Volume, MACD, RSI, KDJ, ATR)
  panels.forEach((p,k)=>{
   const {top,labelY,plotTop,bottom}=geometry.panels[k];p.width=studyOptions[p.type]?.width||1.3;
   let lo=0,hi=1;
   if(p.type==='rsi'){lo=0;hi=100;}
   else{
    let pMin=0,pMax=0;
    const scan=arr=>{for(let i=visStart;i<visEnd;i++){const v=arr[i];if(v!==null&&Number.isFinite(v)){if(v<pMin)pMin=v;if(v>pMax)pMax=v;}}};
    if(p.type==='macd'){scan(p.line);scan(p.signal);scan(p.hist);}
    else if(p.type==='volume'){scan(p.values);p.averages.forEach(scan);}
    else if(p.type==='kdj'){scan(p.K);scan(p.D);scan(p.J);}
    else scan(p.values);
    lo=pMin;hi=pMax||1;
   }
   if(hi===lo)hi=lo+1;
   const y=v=>bottom-(v-lo)/(hi-lo)*(bottom-plotTop),y0=y(0);
   ctx.save();
   ctx.strokeStyle='#8b9bb4';ctx.lineWidth=1*unit;ctx.globalAlpha=.14;ctx.beginPath();ctx.moveTo(plotLeft,top);ctx.lineTo(plotRight,top);ctx.stroke();
   ctx.globalAlpha=1;ctx.fillStyle='#8c98aa';ctx.font=cFont(11);ctx.fillText(p.name,plotLeft+4*unit,labelY);
   if(p.type==='volume'||p.type==='macd'){
    const v=p.type==='volume'?p.values:p.hist;
    ctx.globalAlpha=.55;
    for(const [col,wantUp] of [[cUp,true],[cDown,false]]){
     ctx.fillStyle=col;
     for(let i=visStart;i<visEnd;i++){
      if(v[i]==null)continue;
      const isUp=p.type==='volume'?((bars[i].close>=bars[i].open)!==p.reverse):(v[i]>=0);
      if(isUp!==wantUp)continue;
      const yv=y(v[i]);ctx.fillRect(xIndex(i)-halfW,Math.min(yv,y0),w,Math.max(.4,Math.abs(yv-y0)));
     }
    }
   }
   ctx.restore();
   if(p.type==='volume')p.averages.forEach((v,i)=>drawSeriesCanvas(ctx,v,y,p.colors[i],p.width,null,.7));
   if(p.type==='kdj')['K','D','J'].forEach((v,i)=>drawSeriesCanvas(ctx,p[v],y,p.colors[i],p.width,null,.8));
   if(p.type==='atr')drawSeriesCanvas(ctx,p.values,y,p.colors[0],p.width,null,.8);
   if(p.type==='rsi'){
    ctx.save();ctx.fillStyle=p.colors[0];ctx.globalAlpha=.07;ctx.fillRect(plotLeft,y(70),plotWidth,y(30)-y(70));ctx.restore();
    drawSeriesCanvas(ctx,p.values,y,p.colors[0],p.width,null,.8);
    ctx.save();ctx.strokeStyle='#8b9bb4';ctx.lineWidth=1*unit;ctx.globalAlpha=.22;ctx.setLineDash([3*unit,4*unit]);ctx.beginPath();
    [30,70].forEach(v=>{const yv=y(v);ctx.moveTo(plotLeft,yv);ctx.lineTo(plotRight,yv);});ctx.stroke();
    ctx.setLineDash([]);ctx.globalAlpha=1;ctx.fillStyle='#8c98aa';ctx.font=cFont(11);
    [30,70].forEach(v=>ctx.fillText(String(v),axisX,y(v)+3*unit));ctx.restore();
   }
   if(p.type==='macd'){drawSeriesCanvas(ctx,p.line,y,p.colors[0],p.width,null,.8);drawSeriesCanvas(ctx,p.signal,y,p.colors[1],p.width,null,.8);}
  });
  // 11. Crosshair & Top OHLC Caption
  ctx.save();ctx.font=cFont(12);ctx.textAlign='left';ctx.textBaseline='alphabetic';
  if(hover&&cursorMode!=='arrow'&&cursorMode!=='eraser'){
   const i=Math.max(0,Math.round(pointIndex(hover.t))),b=bars[i],x=xIndex(i),y=yPrice(hover.p);
   if(cursorMode==='dot'){ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(x,y,3*unit,0,Math.PI*2);ctx.fill();}
   else{
    ctx.strokeStyle='#657889';ctx.lineWidth=1*unit;ctx.setLineDash([3*unit,3*unit]);ctx.beginPath();
    ctx.moveTo(x,priceTop);ctx.lineTo(x,geometry.gridBottom);
    if(y>=priceTop&&y<=priceBottom){ctx.moveTo(plotLeft,y);ctx.lineTo(plotRight,y);}
    ctx.stroke();ctx.setLineDash([]);
    if(y>=priceTop&&y<=priceBottom){ctx.fillStyle='#d5e0ec';ctx.fillText(fmt(hover.p),axisX,y-3*unit);}
   }
   const caption=b?`${date(b.t)} UTC+8   开 ${fmt(b.open)}  高 ${fmt(b.high)}  低 ${fmt(b.low)}  收 ${fmt(b.close)}${b.confirmed?'':' · 未收盘'}`:`${date(timeAt(i))} UTC+8 · 未来时间 · 尚无行情`;
   ctx.fillStyle='#d6dce7';ctx.fillText(caption,plotLeft+4*unit,17*unit);
   const timeLabel=date(b?b.t:timeAt(i))+' UTC+8',labelWidth=Math.min(plotWidth,(timeLabel.length*7.3+20)*unit),labelLeft=Math.max(plotLeft,Math.min(x-labelWidth/2,plotRight-labelWidth));
   rrectPath(ctx,labelLeft,geometry.axisY-17*unit,labelWidth,24*unit,3*unit);ctx.fillStyle='#35465b';ctx.fill();ctx.strokeStyle='#637a94';ctx.lineWidth=1*unit;ctx.stroke();
   ctx.fillStyle='#ffffff';ctx.fillText(timeLabel,labelLeft+10*unit,geometry.axisY);
  }else{
   const title=model.instId+' · '+periods[api.period]+' · 北京时间（UTC+8） · '+(bars.at(-1).confirmed?'最新 K 线已收盘':'末根 K 线未收盘')+(model.cnRules?' · '+model.cnRules.board+' · '+model.cnRules.priceLimitLabel:'');
   ctx.fillStyle='#d6dce7';ctx.fillText(title,plotLeft+4*unit,17*unit);
  }
  ctx.restore();
  // 12. Ultra-lightweight SVG hit targets (0 DOM writes when no drawings or unchanged!)
  let hitOut='';
  if(!hidden&&shapes.length){
   hitOut=`<defs><clipPath id="price-clip"><rect x="${plotLeft}" y="${priceTop-6*unit}" width="${plotWidth}" height="${priceBottom-priceTop+12*unit}"/></clipPath></defs><g clip-path="url(#price-clip)">`;
   for(const s of shapes)hitOut+=shapeHitMarkup(s);
   if(selected&&!locked){
    const activeShape=shapes.find(s=>s.id===selected&&!s.locked);
    if(activeShape)hitOut+=`<g data-shape="${activeShape.id}">`+activeShape.points.map((p,i)=>`<circle data-handle="${i}" cx="${xTime(p.t)}" cy="${yPrice(p.p)}" r="${7*unit}" fill="transparent" stroke="transparent"/>`).join('')+'</g>';
   }
   hitOut+='</g>';
  }
  if(hitOut!==lastHitMarkup){svg.innerHTML=hitOut;lastHitMarkup=hitOut;}
 }
 function render(){if(!model||bars.length<2){svg.innerHTML='';lastHitMarkup='';if(canvasCtx){canvasCtx.setTransform(1,0,0,1,0,0);canvasCtx.fillStyle='#111317';canvasCtx.fillRect(0,0,canvas.width,canvas.height);}updateHistoryStatus();return;}
  count=Math.min(bars.length,Math.max(20,count));end=Math.max(count,Math.min(ChartMath.maxViewportEnd(bars.length,count),end));updateHistoryStatus();
  let cw=svg.clientWidth,ch=svg.clientHeight;
  geometry=ChartMath.layout(cw,ch,panels.length);if(!geometry)return;
  const nextMinHeight=geometry.minHeight+'px';
  if(svg.style.minHeight!==nextMinHeight){
   svg.style.minHeight=nextMinHeight;
   if(svg.parentElement&&svg.parentElement.classList?.contains?.('chart-stage'))svg.parentElement.style.minHeight=nextMinHeight;
   cw=svg.clientWidth;ch=svg.clientHeight;
   geometry=ChartMath.layout(cw,ch,panels.length);if(!geometry)return;
  }
  ({unit,priceTop,priceBottom,plotLeft,plotRight,plotWidth,axisX}=geometry);canvasHeight=geometry.height;
  const nextViewBox='0 0 1000 '+canvasHeight;
  if(nextViewBox!==lastViewBox){svg.setAttribute('viewBox',nextViewBox);svg.setAttribute('preserveAspectRatio','none');lastViewBox=nextViewBox;}
  const visStart=start(),visEnd=Math.min(end,bars.length);
  let min=Infinity,max=-Infinity;
  for(let i=visStart;i<visEnd;i++){const b=bars[i];if(b.low<min)min=b.low;if(b.high>max)max=b.high;}
  for(let j=0;j<overlays.length;j++){const ov=overlays[j].values;for(let i=visStart;i<visEnd;i++){const v=ov[i];if(v!==null&&Number.isFinite(v)){if(v<min)min=v;if(v>max)max=v;}}}
  if(!Number.isFinite(min)||!Number.isFinite(max)){min=0;max=1;}
  const pad=(max-min||max*.01)*.09;low=min-pad;high=max+pad;
  if(canvasCtx){renderCanvas(canvasCtx,cw,ch);return;}
  // Paint order (bottom -> top): Grid -> Fibonacci -> MA/Overlays -> User Drawings -> K-lines -> Interactive Handles/Crosshair.
  let out=`<defs><clipPath id="price-clip"><rect x="${plotLeft}" y="${priceTop-6*unit}" width="${plotWidth}" height="${priceBottom-priceTop+12*unit}"/></clipPath></defs><rect width="1000" height="${canvasHeight}" fill="#111317"/>`;
  out+='<g class="chart-grid" pointer-events="none">';
  for(let i=0;i<6;i++){const y=priceTop+i*(priceBottom-priceTop)/5,p=high-i*(high-low)/5;out+=line(plotLeft,y,plotRight,y,'#8b9bb4',1,'stroke-opacity=".07"')+text(axisX,y+4*unit,fmt(p),'#8c98aa',12);}
  let previousTick=null;for(let i=0;i<geometry.tickCount;i++){const index=start()+Math.round((count-1)*i/(geometry.tickCount-1)),x=xIndex(index),t=timeAt(index),label=ChartMath.timeAxisLabel(t,api.period,previousTick),labelWidth=label.length*7.3*unit;out+=line(x,priceTop,x,geometry.gridBottom,'#8b9bb4',1,'stroke-opacity=".055"')+text(Math.max(plotLeft,Math.min(x-labelWidth/2,plotRight-labelWidth)),geometry.axisY,label,'#8c98aa',12);previousTick=t;}
  out+='</g>';
  if(end>bars.length){
   const boundary=xIndex(bars.length-.5);
   out+='<g class="chart-future-space" pointer-events="none">'+line(boundary,priceTop,boundary,geometry.gridBottom,'#6b7c93',1,`stroke-opacity=".28" stroke-dasharray="${4*unit} ${6*unit}"`);
   if(plotRight-boundary>130*unit)out+=text(boundary+10*unit,priceTop+16*unit,'未来时间 · 可画线','#7b8b9e',11);
   out+='</g>';
  }
  out+='<g class="chart-fib-layer" clip-path="url(#price-clip)">';
  if(!hidden){shapes.forEach(s=>{if(isFibLayer(s.type))out+=shapeBackdrop(s);});shapes.forEach(s=>{if(isFibLayer(s.type))out+=shapeMarkup(s);});}
  if(first&&hover&&isFibLayer(tool))out+=shapeBackdrop({type:tool,points:[first,hover]});
  out+='</g>';
  out+='<g class="chart-indicators" clip-path="url(#price-clip)" pointer-events="none">';
  if(studyOptions.boll.enabled&&!studyOptions.boll.hidden&&bollBand){const b=bollBand,pts=[];for(let i=start();i<Math.min(end,bars.length);i++)if(b.upper[i]!=null)pts.push([i,b.upper[i],b.lower[i]]);if(pts.length)out+=`<polygon points="${pts.map(p=>xIndex(p[0])+','+yPrice(p[1])).concat(pts.slice().reverse().map(p=>xIndex(p[0])+','+yPrice(p[2]))).join(' ')}" fill="${studyOptions.boll.colors[0]}" fill-opacity=".05"/>`;}
  overlays.forEach(o=>{if(o.dots){for(let i=start();i<Math.min(end,bars.length);i++)if(o.values[i]!=null)out+=`<circle cx="${xIndex(i)}" cy="${yPrice(o.values[i])}" r="${1.6*unit}" fill="${o.color}" fill-opacity="${o.opacity??.6}"/>`;}else out+=path(o.values,yPrice,o.color,o.width,o.dash,o.opacity??.6);});
  out+='</g>';
  out+='<g class="chart-drawings" clip-path="url(#price-clip)">';
  if(!hidden)shapes.forEach(s=>{if(!isFibLayer(s.type))out+=shapeMarkup(s);});
  out+='</g>';
  out+='<g class="chart-candles" pointer-events="none"><g clip-path="url(#price-clip)">';const w=ChartMath.candleWidth(count,geometry),cUp=upHex(),cDown=downHex();
  for(let i=start();i<Math.min(end,bars.length);i++){const b=bars[i],x=xIndex(i),color=b.close>=b.open?cUp:cDown;out+=line(x,yPrice(b.high),x,yPrice(b.low),color)+`<rect x="${x-w/2}" y="${Math.min(yPrice(b.open),yPrice(b.close))}" width="${w}" height="${Math.max(unit,Math.abs(yPrice(b.open)-yPrice(b.close)))}" fill="${color}" opacity="${b.confirmed?1:.85}"/>`;}
  const latest=bars.at(-1),close=Number(model.ticker?.last)>0?Number(model.ticker.last):latest.close,closeColor=close>=latest.open?cUp:cDown,closeVisible=close>=low&&close<=high;
  if(closeVisible)out+=line(plotLeft,yPrice(close),plotRight,yPrice(close),closeColor,1,'stroke-dasharray="4 4" stroke-opacity=".55"');
  out+='</g></g>';
  if(first&&hover)out+='<g class="chart-preview" clip-path="url(#price-clip)" pointer-events="none">'+shapeMarkup({type:tool,points:tool==='path'?[...pathPoints,hover]:channelBase?[...channelBase,hover]:[first,hover],color:$('drawing-color').value,width:tool==='fib'?1:(Number($('drawing-width').value)||1.5)},true)+'</g>';
  if(!hidden&&selected&&!locked){const activeShape=shapes.find(s=>s.id===selected&&!s.locked);if(activeShape){const handleColor=activeShape.type==='fib'&&!activeShape.customColor?'#9aa8bc':activeShape.color;out+=`<g class="chart-handles" clip-path="url(#price-clip)"><g data-shape="${activeShape.id}">`+activeShape.points.map((p,i)=>`<circle data-handle="${i}" cx="${xTime(p.t)}" cy="${yPrice(p.p)}" r="${5.5*unit}" fill="#131e2b" stroke="${handleColor}" stroke-width="${1.8*unit}"/>`).join('')+'</g></g>';}}
  if(closeVisible)out+=`<g class="chart-last-price"><rect x="${plotRight}" y="${yPrice(close)-11*unit}" width="${84*unit}" height="${22*unit}" rx="${2*unit}" fill="${closeColor}"/>${text(axisX,yPrice(close)+4.5*unit,fmt(close),'#081417',13)}</g>`;
  panels.forEach((p,k)=>{const {top,labelY,plotTop,bottom}=geometry.panels[k];p.width=studyOptions[p.type]?.width||1.3;let lo=0,hi=1;
   const vals=(p.type==='macd'?[...p.line.slice(start(),end),...p.signal.slice(start(),end),...p.hist.slice(start(),end)]:p.type==='volume'?[...p.values.slice(start(),end),...p.averages.flatMap(a=>a.slice(start(),end))]:p.type==='kdj'?[...p.K.slice(start(),end),...p.D.slice(start(),end),...p.J.slice(start(),end)]:p.values.slice(start(),end)).filter(v=>v!==null&&Number.isFinite(v));
   if(p.type==='rsi'){lo=0;hi=100;}else {lo=Math.min(0,...vals);hi=Math.max(0,...vals)||1;}if(hi===lo)hi=lo+1;
   const y=v=>bottom-(v-lo)/(hi-lo)*(bottom-plotTop);out+=line(plotLeft,top,plotRight,top,'#8b9bb4',1,'stroke-opacity=".14"')+text(plotLeft+4*unit,labelY,p.name,'#8c98aa',11);
   if(p.type==='volume'||p.type==='macd'){const v=p.type==='volume'?p.values:p.hist;for(let i=start();i<Math.min(end,bars.length);i++){if(v[i]==null)continue;const color=p.type==='volume'?((bars[i].close>=bars[i].open)!==p.reverse?cUp:cDown):(v[i]>=0?cUp:cDown);out+=`<rect x="${xIndex(i)-w/2}" y="${Math.min(y(v[i]),y(0))}" width="${w}" height="${Math.max(.4,Math.abs(y(v[i])-y(0)))}" fill="${color}" opacity=".55"/>`;}}
   if(p.type==='volume')p.averages.forEach((v,i)=>out+=path(v,y,p.colors[i],p.width,null,.7));
   if(p.type==='kdj')['K','D','J'].forEach((v,i)=>out+=path(p[v],y,p.colors[i],p.width,null,.8));
   if(p.type==='atr')out+=path(p.values,y,p.colors[0],p.width,null,.8);
   if(p.type==='rsi'){out+=`<rect x="${plotLeft}" y="${y(70)}" width="${plotWidth}" height="${y(30)-y(70)}" fill="${p.colors[0]}" opacity=".07"/>`;out+=path(p.values,y,p.colors[0],p.width,null,.8);[30,70].forEach(v=>out+=line(plotLeft,y(v),plotRight,y(v),'#8b9bb4',1,'stroke-opacity=".22" stroke-dasharray="3 4"')+text(axisX,y(v)+3*unit,v,'#8c98aa',11));}
   if(p.type==='macd')out+=path(p.line,y,p.colors[0],p.width,null,.8)+path(p.signal,y,p.colors[1],p.width,null,.8);
  });
  if(hover&&cursorMode!=='arrow'&&cursorMode!=='eraser'){
   const i=Math.max(0,Math.round(pointIndex(hover.t))),b=bars[i],x=xIndex(i),y=yPrice(hover.p);
   out+='<g pointer-events="none">'+(cursorMode==='dot'?`<circle cx="${x}" cy="${y}" r="${3*unit}" fill="white"/>`:line(x,priceTop,x,geometry.gridBottom,'#657889',1,'stroke-dasharray="3 3"'));
   if(cursorMode!=='dot'&&y>=priceTop&&y<=priceBottom)out+=line(plotLeft,y,plotRight,y,'#657889',1,'stroke-dasharray="3 3"')+text(axisX,y-3*unit,fmt(hover.p),'#d5e0ec');
   out+='</g>';
   const caption=b?`${date(b.t)} UTC+8   开 ${fmt(b.open)}  高 ${fmt(b.high)}  低 ${fmt(b.low)}  收 ${fmt(b.close)}${b.confirmed?'':' · 未收盘'}`:`${date(timeAt(i))} UTC+8 · 未来时间 · 尚无行情`;
   out+=text(plotLeft+4*unit,17*unit,caption,'#d6dce7');
   const timeLabel=date(b?b.t:timeAt(i))+' UTC+8',labelWidth=Math.min(plotWidth,(timeLabel.length*7.3+20)*unit),labelLeft=Math.max(plotLeft,Math.min(x-labelWidth/2,plotRight-labelWidth));
   out+=`<g class="chart-crosshair-time" pointer-events="none"><rect x="${labelLeft}" y="${geometry.axisY-17*unit}" width="${labelWidth}" height="${24*unit}" rx="${3*unit}" fill="#35465b" stroke="#637a94" stroke-width="${unit}"/>`+text(labelLeft+10*unit,geometry.axisY,timeLabel,'#ffffff',12)+'</g>';
  }
  else out+=text(plotLeft+4*unit,17*unit,model.instId+' · '+periods[api.period]+' · 北京时间（UTC+8） · '+(bars.at(-1).confirmed?'最新 K 线已收盘':'末根 K 线未收盘')+(model.cnRules?' · '+model.cnRules.board+' · '+model.cnRules.priceLimitLabel:''),'#d6dce7');
  svg.innerHTML=out;
 }
 function list(){syncQuickToolbar();syncDrawingControls();$('drawing-count').textContent=shapes.length+' 个图形';$('drawing-list').innerHTML=shapes.map((s,i)=>`<button data-pick="${s.id}" class="${selected===s.id?'active':''}">${i+1}. ${escape(names[s.type])} · ${fmt(s.points[0].p)}</button>`).join('');document.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{selected=b.dataset.pick;setTool('select');list();});if(model)studyStrip();}
 api.updateTicker=ticker=>{if(!model||!bars.length||!Number.isFinite(Number(ticker?.last))||Number(ticker.last)<=0||!Number.isFinite(Number(ticker.ts))||Number(ticker.ts)<=0||Number(ticker.ts)<Number(model.ticker?.ts||0))return false;model.ticker={...model.ticker,...ticker};checkDrawingAlerts();scheduleRender();return true;};
 api.updateLiveCandle=candle=>{
  if(!model||!bars.length||api.editing()||!candle||!Number.isFinite(Number(candle.t)))return false;
  const o=Number(candle.open),h=Number(candle.high),l=Number(candle.low),c=Number(candle.close),v=Number(candle.volume);
  if(![o,h,l,c].every(x=>Number.isFinite(x)&&x>0)||!Number.isFinite(v)||v<0||h<Math.max(o,c,l)||l>Math.min(o,c,h))return false;
  const t=Number(candle.t);
  if(t<bars[0].t)return false;
  const clean={t,open:o,high:h,low:l,close:c,volume:v,confirmed:candle.confirmed===true};
  const previous=bars,nextBars=ChartMath.mergeCandles(previous,[clean]);
  end=ChartMath.viewportEnd(previous,nextBars,end,count);
  bars=nextBars;model.candles=nextBars;
  indicators();
  const liveText=model.liveStatus||model.sessionLabel||'实时同步';
  $('chart-caption').textContent=(periods[api.period]||api.period)+' · 北京时间（UTC+8） · 已加载 '+bars.length+' 根 · '+liveText;
  if(!$('indicator-drawer')?.classList?.contains?.('hidden')){
   const swatch=o2=>`<i class="study-swatch${o2.dash?' dashed':''}" style="border-color:${o2.color};background:${o2.color}"></i>`;
   $('chart-legend').innerHTML=overlays.map(o2=>`<span class="study-value">${swatch(o2)}<b>${escape(o2.name)}</b><span>${o2.values.at(-1)==null?'数据不足':fmt(o2.values.at(-1))}</span>`).join('');
  }
  checkDrawingAlerts();scheduleRender();return true;
 };
 api.setLiveStatus=label=>{if(!model||!label)return;model.liveStatus=label;$('chart-caption').textContent=(periods[api.period]||api.period)+' · 北京时间（UTC+8） · 已加载 '+bars.length+' 根 · '+label;};
 api.clear=message=>{cancelScheduled();saveView();model=null;bars=[];key='';history=[];first=null;hover=null;selected=null;shapes=[];drag=null;resetHistory();svg.innerHTML='';lastHitMarkup='';if(canvasCtx){canvasCtx.setTransform(1,0,0,1,0,0);canvasCtx.fillStyle='#111317';canvasCtx.fillRect(0,0,canvas.width,canvas.height);}$('chart-legend').textContent='';$('chart-study-strip').textContent='';$('chart-empty').classList.remove('hidden');$('chart-empty').textContent=message;$('market-price').textContent='—';$('market-change').textContent='等待行情';$('market-source').textContent='数据源：OKX';$('chart-caption').textContent=periods[api.period]+' · 北京时间（UTC+8）';list();};
 api.setData=m=>{const nextKey=contextKey(m.instId,m.period,m.environment),changed=key!==nextKey;
  if(changed){saveView();alertSamples.clear();}
  const savedView=changed?views.get(nextKey):null,previous=savedView?.bars||(changed?[]:bars);
  const previousCount=savedView?.count||count,previousEnd=savedView?.end??end;
  const incoming=ChartMath.mergeCandles([],m.candles),expired=ChartMath.cacheExpired(previous,incoming,m.period);
  const nextBars=ChartMath.mergeCandles(expired?[]:previous,incoming),preservedEnd=ChartMath.viewportEnd(previous,nextBars,previousEnd,previousCount);
  if(!changed&&Number(model?.ticker?.ts)>Number(m.ticker?.ts||0))m={...m,ticker:{...model.ticker}};
  if(!changed&&!expired&&previous.length&&incoming.length&&incoming[0].t<previous[0].t)historyMore=true;
  model=m;svg.setAttribute('aria-label',m.instId+' 可交互 K线图，使用工具在图中画线');bars=nextBars;key=nextKey;api.period=m.period;if(changed){resetHistory();shapes=[];try{const saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))shapes=saved.filter(s=>names[s.type]&&s.type!=='select'&&/^[a-z0-9-]+$/i.test(s.id)&&/^#[0-9a-f]{6}$/i.test(s.color)&&Array.isArray(s.points)&&s.points.length>0&&s.points.length<=200&&s.points.every(p=>Number.isFinite(p.t)&&Number.isFinite(p.p)));}catch{}history=[];selected=null;first=null;drag=null;hover=null;count=Math.min(80,bars.length);end=bars.length;}else if(expired){resetHistory();hover=null;}else end=preservedEnd;
  if(savedView&&!expired){count=savedView.count;end=preservedEnd;historyMore=savedView.historyMore;shapes=savedView.shapes;history=savedView.history;}
  if(expired){historyNotice='行情缓存已过期，已载入最新行情并保留缩放比例';count=Math.min(previousCount,bars.length);end=bars.length+Math.round(count*Math.max(0,previousEnd-previous.length)/previousCount);}
  $('chart-hint').textContent='画线按产品、环境、周期保存在此浏览器。指标独立叠加；不影响自动交易。';refreshChart();checkDrawingAlerts();
  if(expired){$('chart-hint').textContent=historyNotice;if(typeof window.toast==='function')window.toast(historyNotice,false);}
  return model;
 };
 const legend=document.createElement('div');legend.id='chart-legend';legend.className='chart-legend';$('indicator-content').append(legend);
 function zoom(f){
  if(!model||api.editing())return;
  const futureShare=Math.max(0,end-bars.length)/count,requested=Math.max(20,Math.round(count*f));
  let next=Math.min(bars.length,end,requested);
  if(f>1&&!historyMore&&requested>end&&end<bars.length){next=Math.min(bars.length,requested);end=Math.max(end,next);}
  if(next!==count){count=next;if(futureShare)end=bars.length+Math.round(count*futureShare);viewRevision++;}render();
  if(f>1&&(start()===0||(futureShare>0&&requested>bars.length)))return requestHistory({kind:'zoom',count:Math.max(requested,count+Math.ceil(count*.15)),futureShare});
 }
 $('chart-zoom-in').onclick=()=>zoom(.75);$('chart-zoom-out').onclick=()=>zoom(1.3);
 $('chart-left').onclick=()=>{if(!model||historyLoading||api.editing())return;const step=Math.ceil(count*.4);if(historyError)return requestHistory({kind:'left',step},true);const previous=end;end=Math.max(count,end-step);if(end!==previous)viewRevision++;render();if(start()===0)return requestHistory({kind:'left',step},true);};
 $('chart-right').onclick=()=>{if(!model||api.editing())return;end=Math.min(ChartMath.maxViewportEnd(bars.length,count),end+Math.ceil(count*.4));viewRevision++;render();};
 $('chart-reset').onclick=()=>{if(!model||api.editing())return;end=bars.length;count=Math.min(80,bars.length);viewRevision++;render();};
 $('chart-period').onchange=()=>{if(drag){$('chart-period').value=api.period;return;}first=null;hover=null;api.period=$('chart-period').value;resetHistory();api.onPeriod();};
 function showIndicators(show){document.querySelector('.market-panel').classList.toggle('indicators-open',show);$('indicator-drawer').classList.toggle('hidden',!show);$('toggle-indicators').setAttribute('aria-expanded',String(show));render();}
 $('toggle-indicators').onclick=()=>{renderLibrary();$('study-library').showModal();};
 $('close-indicators').onclick=()=>showIndicators(false);
 document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
 $('apply-indicators').onclick=()=>{const parse=id=>{const vals=$(id).value.split(',').map(x=>Number(x.trim()));if(!vals.length||vals.some(v=>!Number.isInteger(v)||v<2||v>300))throw Error('均线周期请输入 2–300 的整数，以逗号分隔');return [...new Set(vals)];};try{const ma=parse('ma-periods'),ema=parse('ema-periods');for(const k of ['ma','ema','boll','volume','rsi','macd'])settings[k]=$('ind-'+k).checked;settings.maPeriods=ma;settings.emaPeriods=ema;for(const k of ['ma','ema','boll','volume','rsi','macd'])studyOptions[k].enabled=settings[k];studyOptions.ma.params=ma;studyOptions.ema.params=ema;localStorage.setItem('harbor.chart.indicators.v1',JSON.stringify(settings));if(model)api.setData(model);}catch(e){reportError(e.message||'指标未能应用，请检查输入后重试。');}};
 $('drawing-hide').onclick=toggleAllDrawings;
 $('drawing-undo').onclick=()=>{if(locked||shapes.some(s=>s.locked)||!history.length)return;shapes=JSON.parse(history.pop());selected=null;persist();render();list();};
 function remove(){if(!selected||locked||shapes.find(s=>s.id===selected)?.locked)return;remember();shapes=shapes.filter(s=>s.id!==selected);selected=null;persist();render();list();}
 $('drawing-delete').onclick=remove;$('drawing-width').onchange=()=>{const s=!locked&&tool==='select'&&shapes.find(x=>x.id===selected&&!x.locked&&x.type!=='fib');if(s){remember();s.width=Number($('drawing-width').value);persist();render();}};$('drawing-color').onchange=()=>{const s=!locked&&tool==='select'&&shapes.find(x=>x.id===selected&&!x.locked&&x.type!=='fib');if(s){remember();s.color=$('drawing-color').value;persist();render();}};
 $('chart-expand').onclick=()=>{const panel=document.querySelector('.market-panel');panel.classList.toggle('expanded');$('chart-expand').textContent=panel.classList.contains('expanded')?'退出全屏':'全屏看盘';render();};
 function applyWheelFrame(){
  wheelRaf=0;
  if(!model||api.editing()){wheelZoomFactor=1;wheelPanShift=0;return;}
  if(wheelPanShift){
   const shift=wheelPanShift;wheelPanShift=0;
   const next=Math.max(count,Math.min(ChartMath.maxViewportEnd(bars.length,count),end+shift));
   if(next!==end){end=next;viewRevision++;render();}
   if(shift<0&&start()===0)requestHistory({kind:'left',step:Math.ceil(count*.4)});
  }
  if(wheelZoomFactor!==1){
   const factor=wheelZoomFactor;
   const requested=Math.max(20,Math.round(count*factor));
   if(requested===count&&!(factor>1&&start()===0)){
    if((factor>1&&count>=bars.length)||(factor<1&&count<=20))wheelZoomFactor=1;
    return;
   }
   wheelZoomFactor=1;
   zoom(factor);
  }
 }
 svg.addEventListener('gesturestart',e=>{
  if(!model||api.editing())return;
  e.preventDefault();
  gestureActive=true;gestureStartCount=count;gestureScale=1;
 },{passive:false});
 svg.addEventListener('gesturechange',e=>{
  if(!model||api.editing()||!gestureActive)return;
  e.preventDefault();
  const s=Number(e.scale);
  if(!Number.isFinite(s)||s<=0)return;
  gestureScale=s;
  const run=()=>{
   gestureRaf=0;
   if(!model||api.editing())return;
   const target=Math.max(20,gestureStartCount/gestureScale);
   const factor=target/count;
   if(Math.abs(target-count)>=.4||(factor>1&&start()===0))zoom(factor);
  };
  if(typeof requestAnimationFrame!=='function'){run();return;}
  if(!gestureRaf)gestureRaf=requestAnimationFrame(run);
 },{passive:false});
 svg.addEventListener('gestureend',e=>{
  if(gestureActive)e.preventDefault();
  gestureActive=false;
 },{passive:false});
 svg.addEventListener('wheel',e=>{
  if(!model||api.editing())return;
  e.preventDefault();
  if(e.ctrlKey&&gestureActive)return;
  const dx=Number(e.deltaX)||0,dy=Number(e.deltaY)||0;
  const hasRaf=typeof requestAnimationFrame==='function';
  if(!e.ctrlKey&&Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>0){
   const shift=Math.round((dx/Math.max(240,svg.clientWidth||1000))*count*1.6)||(dx>0?1:-1);
   if(!hasRaf){
    const next=Math.max(count,Math.min(ChartMath.maxViewportEnd(bars.length,count),end+shift));
    if(next!==end){end=next;viewRevision++;render();}
    if(shift<0&&start()===0)return requestHistory({kind:'left',step:Math.ceil(count*.4)});
    return;
   }
   wheelPanShift+=shift;
   if(!wheelRaf)wheelRaf=requestAnimationFrame(applyWheelFrame);
   return;
  }
  if(dy===0)return;
  if(!hasRaf)return zoom(dy>0?1.15:.85);
  const now=Date.now();
  if(now-lastWheelTs>350)wheelZoomFactor=1;
  lastWheelTs=now;
  const step=e.ctrlKey
   ?Math.exp(Math.max(-.35,Math.min(.35,dy*.024)))
   :(Math.abs(dy)>=40?(dy>0?1.15:.85):Math.exp(Math.max(-.25,Math.min(.25,dy*.011))));
  wheelZoomFactor=Math.max(.5,Math.min(1.9,wheelZoomFactor*step));
  if(!wheelRaf)wheelRaf=requestAnimationFrame(applyWheelFrame);
 },{passive:false});
 svg.addEventListener('pointerdown',e=>{if(!model||bars.length<2)return;const q=coords(e);if(q.x<plotLeft||q.x>plotRight||q.y<priceTop||q.y>priceBottom)return;svg.focus({preventScroll:true});const p=point(e);
  if(tool!=='select'){
   if(locked){reportError('请先解除画线锁定');return;}
   const definition=drawingDefinitions[tool];
   if(tool==='path'){if(pathPoints.length>=199){reportError('路径最多 200 个点，请按 Enter 完成');return;}pathPoints.push(p);first=pathPoints[0];hover=p;render();return;}
   if(definition.anchors===3&&first&&!channelBase){channelBase=[first,p];hover=p;render();return;}
   if(definition.anchors===1||first){let note='';if(['text','callout'].includes(tool)){note=window.prompt('输入标注文字（最多 200 字）','')||'';if(!note.trim())return;}
    remember();shapes.push({id:crypto.randomUUID(),type:tool,color:$('drawing-color').value,width:tool==='fib'?1:(Number($('drawing-width').value)||1.5),dashed:!!$('drawing-dashed')?.checked,text:note.slice(0,200),scale:(high-low)/(priceBottom-priceTop)*plotWidth/count,points:channelBase?[...channelBase,p]:first?[first,p]:[p]});selected=shapes.at(-1).id;persist();setTool('select');list();
   }else{first=p;hover=p;render();}return;
  }
  const hit=hidden?null:e.target.closest('[data-shape]');selected=hidden?null:hit?hit.dataset.shape:fibAt(q)?.id||null;
  if(cursorMode==='eraser'){remove();return;}
  if((locked||shapes.find(s=>s.id===selected)?.locked)&&selected){drag=null;render();list();return;}
  drag={point:p,x:q.x,end,shape:selected,handle:e.target.getAttribute('data-handle'),original:JSON.stringify(shapes),originalShapes:JSON.parse(JSON.stringify(shapes)),moved:false};svg.setPointerCapture(e.pointerId);render();list();
 });
 svg.addEventListener('pointermove',e=>{if(!model||bars.length<2)return;hoveredShape=e.target.closest('[data-shape]')?.dataset.shape||null;hover=point(e);if(drag){const q=coords(e);if(Math.abs(q.x-drag.x)>2*unit||Math.abs(hover.p-drag.point.p)>(high-low)*.003)drag.moved=true;
   if(drag.shape){const old=(drag.originalShapes||JSON.parse(drag.original)).find(s=>s.id===drag.shape),current=shapes.find(s=>s.id===drag.shape);if(drag.handle!==null){current.points=old.points.map((p,i)=>i===Number(drag.handle)?hover:p);}else current.points=old.points.map(p=>({t:p.t+hover.t-drag.point.t,p:p.p+hover.p-drag.point.p}));}
   else{const next=Math.max(count,Math.min(ChartMath.maxViewportEnd(bars.length,count),drag.end-Math.round((q.x-drag.x)*count/plotWidth)));if(next!==end)viewRevision++;end=next;}
  }scheduleRender();});
 function release(){const reachedLeft=drag&&!drag.shape&&drag.moved&&start()===0;if(drag&&drag.shape&&drag.moved){history.push(drag.original);if(history.length>50)history.shift();persist();}drag=null;flushHistory();list();render();if(reachedLeft&&start()===0)return requestHistory({kind:'left',step:Math.ceil(count*.4)});}
 svg.addEventListener('pointerup',release);svg.addEventListener('pointercancel',release);svg.addEventListener('pointerleave',()=>{if(!drag&&!first){hover=null;scheduleRender();}});
 svg.addEventListener('keydown',e=>{if(e.key==='Enter'&&tool==='path'&&pathPoints.length>=2){remember();shapes.push({id:crypto.randomUUID(),type:'path',points:pathPoints.slice(),color:$('drawing-color').value,width:Number($('drawing-width').value)});persist();setTool('select');list();}if(e.key==='Escape'){first=null;selected=null;setTool('select');list();}if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove();}});
 api.resize=()=>{if(!drag)scheduleRender();};
 new ResizeObserver(()=>{if(model&&!drag)scheduleRender();}).observe(svg);
 let studyCategory='主图',editingStudy=null;
 function studyStrip(){
  const strip=$('chart-study-strip');if(!strip)return;strip.innerHTML='';
  const enabledStudies=Object.values(studyOptions).filter(o=>o.enabled);
  const allStudiesHidden=enabledStudies.length>0&&enabledStudies.every(o=>o.hidden);
  const actions=document.createElement('span');actions.className='study-strip-actions';
  const eyeIcon=off=>off?'<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12Q12 3 22 12Q12 21 2 12M3 3l18 18"/></svg>':'<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12Q12 3 22 12Q12 21 2 12"/><circle cx="12" cy="12" r="3"/></svg>';
  const indBtn=document.createElement('button');indBtn.id='toggle-all-studies';indBtn.type='button';indBtn.className='strip-toggle';
  indBtn.innerHTML=eyeIcon(allStudiesHidden)+(allStudiesHidden?'显示指标':'隐藏指标');
  indBtn.title=enabledStudies.length?(allStudiesHidden?'显示所有技术指标':'一键隐藏所有技术指标，快速查看裸 K'):'当前未启用技术指标';
  indBtn.setAttribute('aria-label',allStudiesHidden?'显示所有指标':'隐藏所有指标');
  indBtn.setAttribute('aria-pressed',String(allStudiesHidden));
  indBtn.setAttribute('data-quick-visibility','studies');
  indBtn.disabled=!enabledStudies.length;
  indBtn.onclick=toggleAllStudies;
  const drawBtn=document.createElement('button');drawBtn.id='toggle-all-drawings';drawBtn.type='button';drawBtn.className='strip-toggle';
  drawBtn.innerHTML=eyeIcon(hidden)+(hidden?'显示画线':'隐藏画线')+(shapes.length?' ('+shapes.length+')':'');
  drawBtn.title=hidden?'显示所有画线':'一键隐藏所有画线（含趋势线与斐波那契）';
  drawBtn.setAttribute('aria-label',hidden?'显示所有画线':'隐藏所有画线');
  drawBtn.setAttribute('aria-pressed',String(hidden));
  drawBtn.setAttribute('data-quick-visibility','drawings');
  drawBtn.onclick=toggleAllDrawings;
  const colorBtn=document.createElement('button');colorBtn.id='toggle-cn-colors';colorBtn.type='button';colorBtn.className='strip-toggle';
  colorBtn.textContent=cnColorMode?'红涨绿跌':'绿涨红跌';
  colorBtn.title='切换中国 A 股「红涨绿跌」与国际「绿涨红跌」配色';
  colorBtn.setAttribute('aria-label','切换红涨绿跌与绿涨红跌');
  colorBtn.setAttribute('aria-pressed',String(cnColorMode));
  colorBtn.onclick=()=>api.toggleCnColors();
  actions.append(indBtn,drawBtn,colorBtn);strip.append(actions);
  for(const [k,o] of Object.entries(studyOptions)){if(!o.enabled)continue;const row=document.createElement('span');row.className='study-control'+(o.hidden?' is-hidden':'');const label=document.createElement('b');label.textContent=studyDefs[k][0]+' '+o.params.join('/');label.style.color=o.colors[0];row.append(label);for(const [symbol,title,action] of [['◉',o.hidden?'显示':'隐藏',()=>{o.hidden=!o.hidden;saveStudies();}],['⚙','参数与颜色',()=>editStudy(k)],['×','移除',()=>{o.enabled=false;saveStudies();}]]){const b=document.createElement('button');b.textContent=symbol;b.title=title;b.setAttribute('aria-label',title+' '+studyDefs[k][0]);if(symbol==='◉')b.setAttribute('aria-pressed',String(!o.hidden));b.onclick=action;row.append(b);}strip.append(row);}
 }
 function renderLibrary(){const box=$('study-library-list'),query=$('study-search').value.toLowerCase();box.replaceChildren();for(const [k,d] of Object.entries(studyDefs)){if(d[2]!==studyCategory||!d.join(' ').toLowerCase().includes(query))continue;const row=document.createElement('div');row.className='study-library-row';const detail=document.createElement('div');const title=document.createElement('b');title.textContent=d[0]+' · '+d[1];const note=document.createElement('p');note.textContent=d[3];detail.append(title,note);const add=document.createElement('button');add.className='button';add.textContent=studyOptions[k].enabled?'移除':'添加';add.onclick=()=>{studyOptions[k].enabled=!studyOptions[k].enabled;studyOptions[k].hidden=false;saveStudies();renderLibrary();};const gear=document.createElement('button');gear.className='button';gear.textContent='设置';gear.onclick=()=>editStudy(k);row.append(detail,add,gear);box.append(row);}if(!box.children.length)box.textContent='没有匹配的指标';}
 function editStudy(k){editingStudy=k;const o=studyOptions[k];$('study-edit-title').textContent=studyDefs[k][0]+' · '+studyDefs[k][1];$('study-edit-help').textContent=studyDefs[k][3]+'；多参数用英文逗号分隔';$('study-params').value=o.params.join(',');$('study-params').disabled=k==='vwap';$('study-colors').replaceChildren();Array.from({length:Math.max(o.params.length,4)},(_,i)=>o.colors[i%o.colors.length]).forEach((c,i)=>{const label=document.createElement('label');label.textContent='线色 '+(i+1);if(k==='ma'||k==='ema'){const check=document.createElement('input');check.type='checkbox';check.dataset.line=String(i);check.checked=o.lineVisible[i]!==false;label.append(check);}const input=document.createElement('input');input.type='color';input.value=c;label.append(input);$('study-colors').append(label);});$('study-line-width').value=o.width;$('study-reverse-volume').checked=o.reverseVolume;$('volume-color-option').hidden=k!=='volume';$('study-edit-error').textContent='';$('study-edit').showModal();}
 function setupStudyUI(){
 const uiEvents=new AbortController();menuController=createDrawingMenus(document);
 const holder=document.createElement('div');holder.innerHTML=`<dialog id="study-library" class="study-modal"><div class="study-modal-head"><h2>指标库</h2><button type="button" data-close-study>×</button></div><input id="study-search" placeholder="搜索名称、缩写或说明" aria-label="搜索技术指标"><div class="study-library-layout"><nav><button data-study-category="主图" aria-pressed="true">主图指标</button><button data-study-category="副图" aria-pressed="false">副图指标</button><button id="open-objects">管理画线 →</button></nav><div id="study-library-list"></div></div></dialog><dialog id="study-edit" class="study-modal"><div class="study-modal-head"><h2 id="study-edit-title"></h2><button data-close-study>×</button></div><p id="study-edit-help"></p><form id="study-edit-form"><label>周期 / 参数<input id="study-params" required></label><div id="study-colors"></div><label>线宽<input id="study-line-width" type="number" min="1" max="4" step="0.1" value="1"></label><label id="volume-color-option"><input id="study-reverse-volume" type="checkbox"> 阳红阴绿（默认阳绿阴红）</label><p id="study-edit-error" role="alert"></p><button class="button primary">保存设置</button></form></dialog>`;document.body.append(holder);
 holder.querySelectorAll('[data-close-study]').forEach(b=>b.onclick=()=>b.closest('dialog').close());$('study-search').oninput=renderLibrary;holder.querySelectorAll('[data-study-category]').forEach(b=>b.onclick=()=>{studyCategory=b.dataset.studyCategory;holder.querySelectorAll('[data-study-category]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderLibrary();});$('open-objects').onclick=()=>{$('study-library').close();showIndicators(true);};
 $('study-edit-form').onsubmit=e=>{e.preventDefault();try{const p=$('study-params').value.trim()?$('study-params').value.split(',').map(Number):[];validateStudy(editingStudy,p);studyOptions[editingStudy].params=p;studyOptions[editingStudy].colors=[...$('study-colors').querySelectorAll('input[type=color]')].map(x=>x.value);studyOptions[editingStudy].lineVisible=[...$('study-colors').querySelectorAll('[data-line]')].map(x=>x.checked);studyOptions[editingStudy].width=Math.min(4,Math.max(1,Number($('study-line-width').value)||defaultStudyWidth(editingStudy)));studyOptions[editingStudy].reverseVolume=$('study-reverse-volume').checked;saveStudies();$('study-edit').close();}catch(error){$('study-edit-error').textContent=error.message;}};
 const palette=['#FFD700','#FFFFFF','#29B6F6','#AB47BC','#EF5350','#26A69A','#FF9800','#E0E0E0'];
 const rail=document.querySelector('.drawing-tools');const styles=document.createElement('details');styles.className='drawing-style-menu';const sum=document.createElement('summary');sum.textContent='样式 ▸';styles.append(sum);const pop=document.createElement('div');pop.className='drawing-style-pop';pop.innerHTML='<b>画线样式</b><div class="drawing-palette"></div><label>自定义 Hex<input id="drawing-hex" value="#FFD700" pattern="#[0-9a-fA-F]{6}" maxlength="7"></label><div class="drawing-widths"></div><label><input type="checkbox" id="drawing-dashed"> 虚线</label>';styles.append(pop);rail.append(styles);menuController.register('style',styles,sum,pop,show=>{styles.open=show;});
 const applyColor=c=>{$('drawing-color').value=c;$('drawing-hex').value=c;$('drawing-color').onchange();};palette.forEach(c=>{const b=document.createElement('button');b.type='button';b.style.background=c;b.title=c;b.setAttribute('aria-label','线色 '+c);b.onclick=()=>applyColor(c);pop.querySelector('.drawing-palette').append(b);});$('drawing-hex').onchange=()=>{if(/^#[a-f0-9]{6}$/i.test($('drawing-hex').value))applyColor($('drawing-hex').value);else reportError('Hex 颜色格式应为 #FFD700');};[1,1.5,2,3,4].forEach(n=>{const b=document.createElement('button');b.textContent=n+'px';b.onclick=()=>{$('drawing-width').value=String(n);$('drawing-width').onchange();};pop.querySelector('.drawing-widths').append(b);});$('drawing-dashed').onchange=()=>{const s=shapes.find(x=>x.id===selected);if(!locked&&s&&!s.locked&&s.type!=='fib'){remember();s.dashed=$('drawing-dashed').checked;persist();render();}};
 const shortcuts=Object.fromEntries(Object.values(drawingDefinitions).map(t=>[t.id,t.shortcut]));
 rail.querySelectorAll('[data-tool]').forEach(b=>b.remove());
 for(const group of toolGroupsConfig){const wrap=document.createElement('div');wrap.className='drawing-tool-group';wrap.dataset.group=group.id;const main=document.createElement('button');main.type='button';const initial=group.items[0];main.dataset.tool=initial.id;main.innerHTML=initial.icon;main.setAttribute('aria-label',initial.name);main.dataset.tip=group.name+' · '+initial.shortcut;main.onclick=()=>setTool(main.dataset.tool);const more=document.createElement('button');more.type='button';more.className='tool-more';more.textContent='▸';more.setAttribute('aria-label','展开'+group.name);const menu=document.createElement('div');menu.className='tool-submenu';menu.hidden=true;wrap.append(main,more,menu);rail.insertBefore(wrap,rail.querySelector('label'));menuController.register(group.id,wrap,more,menu);
 for(const item of group.items){const b=document.createElement('button');b.type='button';b.innerHTML=item.icon;const label=document.createElement('span');label.textContent=item.name+'  '+item.shortcut;b.append(label);if(item.drawingType==='control'){b.dataset.control=item.id;b.setAttribute('aria-pressed','false');}b.onclick=()=>{if(item.drawingType!=='control'){main.dataset.tool=item.id;main.innerHTML=item.icon;main.setAttribute('aria-label',item.name);main.dataset.tip=item.name+' · '+item.shortcut;}setTool(item.id);};menu.append(b);}}
 api.toolGroupsConfig=toolGroupsConfig;api.indicatorConfigs=indicatorConfigs;
 rail.querySelectorAll('button,input,select,summary').forEach(b=>{b.dataset.tip=b.dataset.tool?names[b.dataset.tool]+' · '+shortcuts[b.dataset.tool]:b.getAttribute('aria-label')||b.title||b.textContent.trim();});
 const tip=document.createElement('div');tip.className='chart-tooltip';tip.hidden=true;tip.setAttribute('role','tooltip');document.body.append(tip);let timer;rail.addEventListener('pointerover',e=>{const b=e.target.closest('[data-tip]');if(!b)return;clearTimeout(timer);timer=setTimeout(()=>{tip.textContent=b.dataset.tip;const r=b.getBoundingClientRect();tip.style.left=(r.right+10)+'px';tip.style.top=Math.max(8,Math.min(innerHeight-45,r.top))+'px';tip.hidden=false;},300);},{signal:uiEvents.signal});rail.addEventListener('pointerout',()=>{clearTimeout(timer);tip.hidden=true;},{signal:uiEvents.signal});
 document.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,dialog')||!$('overview').classList.contains('active'))return;const t=Object.keys(shortcuts).find(k=>shortcuts[k]===(e.altKey?'Alt+':'')+(e.altKey&&/^Key[A-Z]$/.test(e.code)?e.code.slice(3):e.key.toUpperCase()));if(t){e.preventDefault();setTool(t);}if(e.key==='Escape'){first=null;channelBase=null;selected=null;setTool('select');menuController.close();list();}},{signal:uiEvents.signal});
 setupQuickToolbar(uiEvents.signal);
 const dispose=()=>{menuController.destroy();uiEvents.abort();clearTimeout(timer);tip.remove();};
 api.destroy=dispose;
 window.addEventListener('pagehide',e=>{if(!e.persisted)dispose();},{signal:uiEvents.signal});
 studyStrip();
 }
 function setupQuickToolbar(signal){
  const host=document.querySelector('.pro-chart'),rail=document.querySelector('.drawing-tools');
  const legacy=document.createElement('div');legacy.hidden=true;legacy.className='drawing-legacy-state';
  for(const el of [...rail.children])if(el.matches('label,.drawing-style-menu,#drawing-hide,#drawing-undo,#drawing-delete'))legacy.append(el);
  document.body.append(legacy);
  const icons={handle:'<circle cx="8" cy="5" r="1"/><circle cx="16" cy="5" r="1"/><circle cx="8" cy="12" r="1"/><circle cx="16" cy="12" r="1"/><circle cx="8" cy="19" r="1"/><circle cx="16" cy="19" r="1"/>',templates:'<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><rect x="14" y="14" width="6" height="6"/>',color:'<path d="m5 16 10-12 4 4L9 20H4zM13 6l4 4"/>',settings:'<path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3z"/><circle cx="12" cy="12" r="3"/>',alert:'<circle cx="11" cy="11" r="8"/><path d="M11 6v5l3 2M19 15v7M15.5 18.5h7"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7-2M12 14v3"/>',delete:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',undo:'<path d="M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12"/>'};
  const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+icons[k]+'</svg>';
  const bar=document.createElement('div');bar.id='drawing-quick-toolbar';bar.className='drawing-quick-toolbar';bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','选中画线快捷工具条');
  const labels={handle:'拖动工具条',templates:'样式预设',color:'线条颜色',width:'线宽与线型',settings:'画线详细设置',alert:'创建本地价格警报',lock:'锁定画线',delete:'删除画线（Delete）',more:'更多操作'};
  for(const k of Object.keys(labels)){const b=document.createElement('button');b.type='button';b.dataset.quick=k;b.setAttribute('aria-label',labels[k]);b.title=labels[k];b.dataset.tip=labels[k];b.innerHTML=k==='width'?'<span>— 1.5px</span>':icon(k);bar.append(b);}
  const pop=document.createElement('div');pop.className='drawing-quick-pop';pop.hidden=true;bar.append(pop);host.append(bar);
  const manage=document.createElement('div');manage.className='drawing-global-controls';
  for(const k of ['magnet','lock','hide','removeAll']){const b=document.createElement('button');b.type='button';b.innerHTML=drawingDefinitions[k].icon;b.dataset.control=k;b.dataset.tip=drawingDefinitions[k].name;b.title=b.dataset.tip;b.setAttribute('aria-label',b.dataset.tip);b.setAttribute('aria-pressed','false');b.onclick=()=>{setTool(k);syncQuickToolbar();};manage.append(b);}
  const undo=document.createElement('button');undo.innerHTML=icon('undo');undo.setAttribute('aria-label','撤销画线操作');undo.dataset.tip='撤销画线操作';undo.onclick=()=>$('drawing-undo').click();manage.append(undo);rail.append(manage);
  // Controls live at the bottom; the fifth drawing group keeps only its ruler.
  rail.querySelectorAll('[data-group="controls"] .tool-more,[data-group="controls"] .tool-submenu').forEach(el=>el.hidden=true);
  const target=()=>shapes.find(s=>s.id===selected),editable=()=>!locked&&!target()?.locked;
  let bound=null,activePop=null,position=null,moving=null;
  function closePop(){activePop=null;pop.hidden=true;pop.replaceChildren();bar.querySelectorAll('[aria-expanded]').forEach(b=>b.setAttribute('aria-expanded','false'));}
  function mutate(fn){const s=target();if(!s||!editable())return;remember();fn(s);persist();render();list();}
  function action(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;pop.append(b);return b;}
  function open(k){if(activePop===k){closePop();return;}closePop();activePop=k;pop.classList.toggle('above',bar.offsetTop>host.clientHeight/2);pop.hidden=false;bar.querySelector('[data-quick="'+k+'"]').setAttribute('aria-expanded','true');const s=target();if(!s)return;
   if(k==='templates')for(const [name,color,width,dashed] of [['重点 · 金色','#E5C158',2,false],['辅助 · 银白','#C5CEDB',1,true],['支撑 · 青绿','#26A69A',1.5,false],['阻力 · 珊瑚','#EF5350',1.5,false]])action(name,()=>{mutate(s=>Object.assign(s,{color,width,dashed,customColor:true,customWidth:s.type==='fib'?true:s.customWidth}));closePop();});
   if(k==='color'){const colors=document.createElement('div');colors.className='quick-color-grid';pop.append(colors);for(const c of ['#FFD700','#FFFFFF','#29B6F6','#AB47BC','#EF5350','#26A69A','#FF9800','#E0E0E0']){const b=document.createElement('button');b.style.background=c;b.setAttribute('aria-label','设为 '+c);b.onclick=()=>mutate(s=>{s.color=c;s.customColor=true;});colors.append(b);}const label=document.createElement('label');label.textContent='自定义 Hex';const input=document.createElement('input');input.value=s.color;input.maxLength=7;input.setAttribute('aria-label','自定义画线颜色');input.onchange=()=>{if(/^#[a-f\d]{6}$/i.test(input.value))mutate(s=>{s.color=input.value;s.customColor=true;});else reportError('颜色请输入 #RRGGBB');};label.append(input);pop.append(label);if(s.type==='fib')action('恢复斐波那契分级配色',()=>{mutate(s=>{s.customColor=false;s.customWidth=false;s.width=1;});closePop();});}
   if(k==='width'){for(const n of [1,1.5,2,3,4])action('━ '+n+'px',()=>{mutate(s=>{s.width=n;if(s.type==='fib')s.customWidth=true;});closePop();});for(const [label,dashed] of [['实线',false],['虚线',true]])action(label,()=>{mutate(s=>s.dashed=dashed);closePop();});}
   if(k==='more'){action('置于顶层',()=>{mutate(s=>{shapes=shapes.filter(x=>x!==s);shapes.push(s);});closePop();});action('置于底层',()=>{mutate(s=>{shapes=shapes.filter(x=>x!==s);shapes.unshift(s);});closePop();});action('克隆图元',()=>{mutate(s=>{const clone=JSON.parse(JSON.stringify(s));clone.id=crypto.randomUUID();delete clone.alert;clone.points=clone.points.map(p=>({t:p.t,p:p.p+(high-low)*.015}));shapes.push(clone);selected=clone.id;});closePop();});action('反转锚点方向',()=>{mutate(s=>{if(s.points.length>1)[s.points[0],s.points[1]]=[s.points[1],s.points[0]];});closePop();});}
  }
  const modal=document.createElement('dialog');modal.className='drawing-properties';modal.innerHTML='<form><h2>画线属性</h2><div class="quick-property-fields"></div><p class="quick-property-error" role="alert"></p><div class="actions"><button type="button" data-cancel>取消</button><button type="submit">保存</button></div></form>';document.body.append(modal);modal.querySelector('[data-cancel]').onclick=()=>modal.close();
  function properties(alertMode=false){const s=target();if(!s||!editable())return;closePop();const id=s.id,context=key;modal.querySelector('h2').textContent=alertMode?'本地价格穿透警报':names[s.type]+' · 属性';const fields=modal.querySelector('.quick-property-fields');fields.replaceChildren();modal.querySelector('[role=alert]').textContent='';
   function field(label,value,type='text'){const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');input.type=type;input.value=value;if(type==='number')input.step='any';l.append(input);fields.append(l);return input;}
   let threshold,follow,anchors=[],note,extension;
   if(alertMode){threshold=field('穿透价格（双向，一次性）',s.alert?.price??s.points.at(-1).p,'number');if(['trend','ray','extended','info','horizontal','hray'].includes(s.type)){follow=document.createElement('input');follow.type='checkbox';follow.checked=s.alert?s.alert.mode==='line':true;const l=document.createElement('label');l.append(follow,document.createTextNode(' 跟随线条及其延长线；取消后使用固定价格'));fields.append(l);threshold.disabled=follow.checked;follow.onchange=()=>threshold.disabled=follow.checked;}const hint=document.createElement('p');hint.textContent='支持线条延长线或固定价格水平；区域类图形使用指定价格。仅此页面开启、正在查看该品种与周期且行情刷新时检测（约30秒）；切走或关闭页面不监控。不向交易所提交订单。';fields.append(hint);const removeAlert=document.createElement('button');removeAlert.type='button';removeAlert.textContent='移除已有警报';removeAlert.onclick=()=>{mutate(s=>delete s.alert);modal.close();};fields.append(removeAlert);}
   else{anchors=s.points.map((p,i)=>({t:field('锚点 '+(i+1)+' · 北京时间',new Date(p.t+28800000).toISOString().slice(0,16),'datetime-local'),p:field('锚点 '+(i+1)+' · 价格',p.p,'number')}));note=field('文字备注',s.text||'');note.maxLength=200;if(['fib','trend'].includes(s.type)){extension=document.createElement('input');extension.type='checkbox';extension.checked=!!s.extendRight;const l=document.createElement('label');l.append(extension,document.createTextNode(' 向右延伸'));fields.append(l);}}
   modal.querySelector('form').onsubmit=e=>{e.preventDefault();try{if(id!==selected||context!==key||!editable())throw Error('选择已改变或画线已锁定');if(alertMode){const price=Number(threshold.value);if(!Number.isFinite(price)||price<=0)throw Error('请输入大于0的有效价格');mutate(s=>s.alert={price,mode:follow?.checked?'line':'fixed',enabled:true});alertSamples.delete(key+':'+id);}else{const points=anchors.map(a=>({t:Date.parse(a.t.value+'+08:00'),p:Number(a.p.value)}));if(points.some(p=>!Number.isFinite(p.t)||!Number.isFinite(p.p)||p.p<=0))throw Error('请填写有效的时间与正数价格');mutate(s=>{s.points=points;s.text=note.value;if(extension)s.extendRight=extension.checked;});}modal.close();}catch(e){modal.querySelector('[role=alert]').textContent=e.message;}};modal.showModal();
  }
  bar.addEventListener('click',e=>{const k=e.target.closest('[data-quick]')?.dataset.quick;if(!k||k==='handle')return;if(k==='lock'){const s=target();if(s&&!locked){remember();s.locked=!s.locked;persist();render();list();}closePop();}else if(k==='delete')remove();else if(k==='settings')properties();else if(k==='alert')properties(true);else open(k);},{signal});
  const clamp=()=>{if(!position)return;const w=host.clientWidth,h=host.clientHeight;position.x=Math.max(4,Math.min(position.x,Math.max(4,w-bar.offsetWidth-4)));position.y=Math.max(4,Math.min(position.y,Math.max(4,h-bar.offsetHeight-4)));bar.style.left=position.x+'px';bar.style.top=position.y+'px';bar.style.transform='none';};
  bar.querySelector('[data-quick=handle]').addEventListener('pointerdown',e=>{e.preventDefault();closePop();const r=bar.getBoundingClientRect(),h=host.getBoundingClientRect();position={x:r.left-h.left,y:r.top-h.top};moving={x:e.clientX,y:e.clientY,left:position.x,top:position.y};e.currentTarget.setPointerCapture(e.pointerId);},{signal});
  bar.addEventListener('pointermove',e=>{if(!moving)return;position={x:moving.left+e.clientX-moving.x,y:moving.top+e.clientY-moving.y};clamp();},{signal});for(const name of ['pointerup','pointercancel'])bar.addEventListener(name,()=>moving=null,{signal});
  document.addEventListener('pointerdown',e=>{if(!bar.contains(e.target))closePop();},{signal,capture:true});
  document.addEventListener('keydown',e=>{if(e.target.closest('input,textarea,select,dialog,[contenteditable=true]'))return;if(e.key==='Escape'){selected=null;closePop();render();list();}if(['Delete','Backspace'].includes(e.key)&&selected&&$('overview').classList.contains('active')){e.preventDefault();remove();}},{signal,capture:true});
  window.addEventListener('resize',clamp,{signal});
  syncQuickToolbar=()=>{const s=target();bar.hidden=!s||hidden;if(!s||hidden){closePop();bound=null;return;}if(bound!==s.id){closePop();bound=s.id;}bar.querySelector('[data-quick=color]').style.color=s.color;const displayW=s.type==='fib'&&!s.customWidth?1:(s.width||1.5);bar.querySelector('[data-quick=width]').textContent=(s.dashed?'┄ ':'━ ')+displayW+'px';const lock=bar.querySelector('[data-quick=lock]');lock.innerHTML=icon(s.locked?'lock':'unlock');lock.setAttribute('aria-pressed',String(!!s.locked));lock.setAttribute('aria-label',s.locked?'解锁画线':'锁定画线');lock.title=s.locked?'解锁画线':'锁定画线';for(const b of bar.querySelectorAll('[data-quick]'))b.disabled=b.dataset.quick==='handle'?false:b.dataset.quick==='lock'?locked:!editable();clamp();};
  api.selectDrawing=id=>{selected=shapes.some(s=>s.id===id)?id:null;setTool('select');render();list();};
 }
 const alertSamples=new Map();
 function checkDrawingAlerts(){
  if(!model)return;const price=Number(model.ticker?.last),ts=Number(model.ticker?.ts);if(!Number.isFinite(price)||!Number.isFinite(ts))return;
  for(const s of shapes){if(!s.alert?.enabled||!Number.isFinite(s.alert.price))continue;let level=s.alert.price;
   if(s.alert.mode==='line'){const a=s.points[0],b=s.points[1];level=a.p;if(b){const ai=pointIndex(a.t),bi=pointIndex(b.t);if(Math.abs(bi-ai)<1e-9)continue;level=a.p+(b.p-a.p)*(pointIndex(ts)-ai)/(bi-ai);}}
   if(!Number.isFinite(level))continue;const id=key+':'+s.id,diff=price-level,previous=alertSamples.get(id);alertSamples.set(id,{diff,ts});
   if(previous&&ts>previous.ts&&ts-previous.ts<120000&&previous.diff!==0&&(diff===0||Math.sign(diff)!==Math.sign(previous.diff))){s.alert.enabled=false;s.alert.triggeredAt=ts;persist();reportError(model.instId+' 价格穿透 '+fmt(level)+' · 本地警报');}
  }
 }

 if(document.body)setupStudyUI();
 return api;
})();
