const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'../static');
(async()=>{
 const dom=new JSDOM(fs.readFileSync(root+'/index.html','utf8'),{url:'http://localhost',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
 w.TextDecoder=TextDecoder;w.HarborChart={resize(){}};
 w.eval(fs.readFileSync(root+'/chat-drawer.js','utf8')+'\nwindow.chatModule=HarborChat;');
 const encoder=new TextEncoder();
 function response(events){const bytes=encoder.encode(events);return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=3)c.enqueue(bytes.slice(i,i+3));c.close();}}),{headers:{'Content-Type':'text/event-stream'}});}
 let parsed=[];await w.chatModule.readSSE(response('event: delta\r\ndata: {"text":"中文多字节"}\r\n\r\nevent: done\ndata: {"status":"complete"}\n\n'),(t,v)=>parsed.push([t,v]));
 assert.equal(parsed[0][1].text,'中文多字节');assert.equal(parsed[1][0],'done');
 const context={symbol:'BTC-USDT',market:'crypto',timeframe:'1h',chart:{symbol:'BTC-USDT',period:'1H',environment:'live',asOf:Date.now(),indicators:[{name:'MA10',value:100}],drawings:[{type:'horizontal',points:[{t:1,p:95}]}]}};
 let payloads=[],errors=[],canceled=[];
 w.fetch=async (url,opts)=>{payloads.push(JSON.parse(opts.body));return response('event: started\ndata: {"id":"test"}\n\nevent: stage\ndata: {"stage":"market_report"}\n\nevent: section\ndata: {"name":"final_trade_decision"}\n\nevent: delta\ndata: {"name":"final_trade_decision","text":"有效支撑"}\n\nevent: section_done\ndata: {"name":"final_trade_decision"}\n\nevent: done\ndata: {"status":"complete"}\n\n');};
 const chat=w.chatModule.create({api:async(path,data)=>canceled.push([path,data]),token:()=> 'test',context:()=>context,append:(el,s)=>el.textContent=s,toast:s=>errors.push(s)});
 d.getElementById('toggle-chat').click();assert.equal(d.getElementById('chat-drawer').hidden,false);assert.match(d.getElementById('chat-context').textContent,/BTC-USDT.*1 项指标.*1 个图元/);
 const send=async prompt=>{d.getElementById('chat-prompt').value=prompt;d.getElementById('chat-form').dispatchEvent(new w.Event('submit',{cancelable:true}));await new Promise(r=>setTimeout(r,130));};
 await send('我的支撑线有效吗？');assert.equal(payloads[0].chart.drawings[0].points[0].p,95);assert.match(d.getElementById('chat-feed').textContent,/风控官综合裁决.*有效支撑/s);
 await send('失效条件呢？');assert.equal(payloads[1].history.length,2);assert.equal(payloads[1].history[1].content,'有效支撑');
 context.symbol=context.chart.symbol='ETH-USDT';chat.sync();assert(!d.getElementById('chat-feed').textContent.includes('失效条件呢'));await send('ETH怎么样？');assert.equal(payloads[2].history.length,0);
 context.symbol=context.chart.symbol='BTC-USDT';chat.sync();assert.match(d.getElementById('chat-feed').textContent,/失效条件呢/);
 w.fetch=async()=>response('event: section\ndata: {"name":"market_report"}\n\nevent: delta\ndata: {"name":"market_report","text":"保留内容"}\n\n');await send('断线测试');assert.match(d.getElementById('chat-feed').textContent,/连接已中断/);assert.match(d.getElementById('chat-feed').textContent,/保留内容/);
 w.fetch=async(url,opts)=>new Response(new ReadableStream({start(c){c.enqueue(encoder.encode('event: started\ndata: {"id":"pending"}\n\n'));opts.signal.addEventListener('abort',()=>c.error(new DOMException('Stopped','AbortError')));}}));
 await send('停止测试');assert.equal(d.getElementById('chat-stop').hidden,false);d.getElementById('chat-stop').click();await new Promise(r=>setTimeout(r,60));assert.equal(canceled[0][0],'research-cancel');assert.equal(canceled[0][1].id,'pending');assert.match(d.getElementById('chat-feed').textContent,/已停止/);
 d.getElementById('chat-close').click();assert.equal(d.getElementById('chat-drawer').hidden,true);assert.equal(errors.length,0);chat.destroy();w.close();
 console.log('PASS: UTF-8 / CRLF SSE, chart context, multi-turn history, symbol isolation, partial failure, drawer lifecycle');
})().catch(e=>{console.error(e);process.exitCode=1;});
