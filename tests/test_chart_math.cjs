const assert=require('node:assert/strict');
const m=require('../static/chart.js');
assert.deepEqual(m.sma([1,2,3,4],3),[null,null,2,3]);
assert.deepEqual(m.ema([1,2,3,4],3),[null,null,2,3]);
assert.equal(m.rsi(Array.from({length:30},(_,i)=>i+1)).at(-1),100);
assert.equal(m.rsi(Array.from({length:30},(_,i)=>30-i)).at(-1),0);
assert.equal(m.rsi(Array(30).fill(4)).at(-1),50);
assert.equal(m.boll(Array(30).fill(4)).upper.at(-1),4);
assert.equal(m.boll(Array(30).fill(4)).lower.at(-1),4);
assert.equal(m.macd(Array(60).fill(100)).hist.at(-1),0);
assert.equal(m.sma([1,2],256).at(-1),null);
assert.equal(m.macd(Array(30).fill(100)).signal.at(-1),null);
console.log('Indicator mathematics: 10 assertions passed');

for(const [width,height] of [[1920,360],[2560,400],[900,580],[1440,900]]) {
  for(let panes=0;panes<=3;panes++) {
    const g=m.layout(width,height,panes);
    assert.ok((g.priceBottom-g.priceTop)/g.unit>=180-1e-8,'Main price plot stays at least 180px tall');
    assert.equal(g.panels.length,panes);
    for(const panel of g.panels) {
      assert.ok(panel.plotTop>g.priceBottom);
      assert.ok(panel.bottom<g.gridBottom);
      assert.ok(Math.abs((panel.bottom-panel.plotTop)/g.unit-54)<1e-8);
    }
  }
}
assert.equal(m.layout(0,580,3),null);
assert.equal(m.layout(1000,0,3),null);
assert.equal(m.layout(1920,360,3).minHeight,512);
const hour=t=>Date.parse('2026-10-15T'+t+':00Z');
assert.equal(m.timeAxisLabel(hour('01:00'),'1H'),'10-15 09:00');
assert.equal(m.timeAxisLabel(hour('04:00'),'1H',hour('01:00')),'12:00');
assert.equal(m.timeAxisLabel(Date.parse('2026-10-16T00:00:00Z'),'4H',hour('20:00')),'08:00');
assert.equal(m.timeAxisLabel(hour('04:00'),'1Dutc'),'10-15');
assert.equal(m.timeAxisLabel(hour('04:00'),'1Mutc'),'2026-10');
assert.equal(m.timeAxisLabel(hour('16:00'),'1H',hour('15:00')),'10-16 00:00','Midnight rollover follows Beijing date');
assert.equal(m.beijingISO(Date.parse('2026-12-31T20:30:00Z')).slice(0,16),'2027-01-01T04:30','Beijing display crosses year boundaries');
const oldBars=Array.from({length:300},(_,i)=>({t:i*3600000}));
const newBars=Array.from({length:300},(_,i)=>({t:(i+1)*3600000}));
assert.equal(m.viewportEnd(oldBars,newBars,250,80),249,'Browsing history keeps the same rightmost time after one candle rolls off');
assert.equal(m.viewportEnd(oldBars,newBars,300,80),300,'Live viewport follows latest candle');
assert.equal(m.viewportEnd(oldBars,newBars,80,80),80,'Expired left-edge candles clamp to available history');
assert.equal(m.viewportEnd(oldBars,[],100,80),0);
const months=[0,1,2,3].map(i=>({t:Date.UTC(2026,i,1)}));
assert.equal(m.viewportEnd(months,months.slice(1).concat({t:Date.UTC(2026,4,1)}),3,2),2,'Month boundaries use actual timestamps');
console.log('Chart layout, Beijing axis labels, and rolling viewport checks passed');

for(const width of [320,720,1000,1440,1920,2560]) {
  const g=m.layout(width,580,1);
  assert.ok(Math.abs(g.plotLeft/g.unit-12)<1e-8,'Plot starts 12 screen pixels from the left');
  assert.ok(Math.abs((1000-g.plotRight)/g.unit-92)<1e-8,'Price axis keeps a 92px gutter at every width');
  assert.ok(Math.abs(g.plotWidth/g.unit-(width-104))<1e-8);
  assert.ok(g.axisX>g.plotRight&&g.axisX<1000);
  assert.ok(g.tickCount>=2&&g.tickCount<=8);
  for(const count of [20,80,300]) {
    const start=300-count;
    for(const i of [start,start+.5,start+count/2,299]) {
      const x=m.indexX(i,start,count,g);
      assert.ok(Math.abs(m.indexAtX(x,start,count,g)-i)<1e-8,'Drawings and candles round-trip through the same geometry');
    }
    assert.ok(m.candleWidth(count,g)/g.unit>=2,'Candle bodies stay at least 2px wide');
    const first=m.indexX(start,start,count,g),last=m.indexX(299,start,count,g);
    assert.ok(first>g.plotLeft&&last<g.plotRight,'First and last candle centers remain inside the plot');
    assert.ok(Math.abs((m.indexAtX(first+g.plotWidth/count,start,count,g)-start)-1)<1e-8,'One bar of pointer movement maps to one candle');
  }
}
console.log('Chart clarity: fixed pixel gutters, coordinate round-trips, candle width, and tick density passed');

const merged=m.mergeCandles([{t:2,close:20},{t:1,close:10}],[{t:2,close:22},{t:3,close:30}]);
assert.deepEqual(merged,[{t:1,close:10},{t:2,close:22},{t:3,close:30}]);
assert.equal(m.nextCandleTime(Date.UTC(2026,0,31),'1H'),Date.UTC(2026,0,31,1));
assert.equal(m.cacheExpired([{t:0}],[{t:3600000}],'1H'),false,'Exactly contiguous live pages are merged');
assert.equal(m.cacheExpired([{t:0}],[{t:7200000}],'1H'),true,'A missing hourly candle expires the old cache');
assert.equal(m.nextCandleTime(Date.UTC(2028,1,1),'1Mutc'),Date.UTC(2028,2,1),'Leap February uses the actual UTC calendar');
assert.equal(m.nextCandleTime(Date.UTC(2026,11,1),'1Mutc'),Date.UTC(2027,0,1));
assert.equal(m.cacheExpired([{t:Date.UTC(2026,0,1)}],[{t:Date.UTC(2026,1,1)}],'1Mutc'),false);
assert.equal(m.cacheExpired([{t:Date.UTC(2026,0,1)}],[{t:Date.UTC(2026,2,1)}],'1Mutc'),true);
console.log('History merging and hourly/monthly cache-gap checks passed');

for(const period of ['1H','4H','1Dutc','3Dutc','1Wutc','1Mutc']){
 const anchor=Date.UTC(2028,0,1),rows=[{t:anchor},{t:m.nextCandleTime(anchor,period)}];
 for(const index of [1,1.25,2,2.5,14.75]){
  const time=m.timeAtIndex(rows,index,period);
  assert.ok(Math.abs(m.indexAtTime(rows,time,period)-index)<1e-8,period+' future drawing coordinates round-trip');
 }
}
const monthly=[{t:Date.UTC(2028,0,1)},{t:Date.UTC(2028,1,1)}];
assert.equal(m.timeAtIndex(monthly,2,'1Mutc'),Date.UTC(2028,2,1),'Future month advances to March, not February + 31 days');
assert.equal(m.timeAtIndex(monthly,1.5,'1Mutc'),Date.UTC(2028,1,15,12),'Fractional leap-February position uses 29 days');
assert.equal(m.timeAtIndex(monthly,12,'1Mutc'),Date.UTC(2029,0,1),'Future monthly axis crosses year boundaries');
assert.equal(m.viewportEnd(oldBars,newBars,340,80),340,'Live updates retain the future gap');
assert.equal(m.viewportEnd(oldBars,[{t:-3600000},...oldBars],340,80),341,'Prepending history retains the future gap');
console.log('Future time: six periods, monthly calendar, coordinate round-trips and refresh offsets passed');
