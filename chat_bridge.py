"""SSE transport around the existing isolated TradingAgents graph, no new agents."""
import json
import time

TIMEFRAMES={'1m':'1m','5m':'5m','15m':'15m','1h':'1H','4h':'4H','1d':'1Dutc','3d':'3Dutc','1w':'1Wutc','1mo':'1Mutc'}


def validate_chat(data):
    prompt=data.get('prompt')
    if not isinstance(prompt,str) or not prompt.strip() or len(prompt)>2000:
        raise ValueError('请输入1–2000字的问题')
    timeframe=data.get('timeframe','1h')
    if timeframe not in TIMEFRAMES:raise ValueError('不支持的图表周期')
    history=data.get('history',[])
    if not isinstance(history,list) or len(history)>8:raise ValueError('最多携带8条历史消息')
    clean=[]
    for msg in history:
        if not isinstance(msg,dict) or msg.get('role') not in ('user','assistant') or not isinstance(msg.get('content'),str) or len(msg['content'])>3000:
            raise ValueError('历史消息格式无效')
        clean.append({'role':msg['role'],'content':msg['content']})
    context=data.get('chart',{})
    if not isinstance(context,dict):raise ValueError('图表上下文格式无效')
    # Only chart fields reach the model; ignore arbitrary top-level fields/credentials.
    context={k:context[k] for k in ('symbol','period','environment','asOf','quote','indicators','drawings') if k in context}
    raw=json.dumps(context,ensure_ascii=False,allow_nan=False)
    if len(raw)>18000:raise ValueError('图表上下文过大，请减少画线后重试')
    if context.get('symbol')!=data.get('symbol') or context.get('period')!=TIMEFRAMES[timeframe]:
        raise ValueError('图表与提问标的或周期不一致，请等待行情同步')
    return dict(prompt=prompt.strip(),timeframe=timeframe,period=TIMEFRAMES[timeframe],history=clean,chart=context)


def stream_chat(handler, engine, data):
    from app import Problem
    rag_context = None
    try:
        request=validate_chat(data)
        if engine.enabled:raise ValueError('自动交易运行中，请先停止后再发起追问')
        if not engine.ai:raise ValueError('请先在账户与设置中配置模型')
        row=engine.symbols.resolve(data.get('symbol'),data.get('market'),engine.region)
        rag = getattr(engine, 'rag', None)
        if rag is not None and data.get('useRag', True) is not False:
            try:
                found = rag.search(request['prompt'], top_k=4, symbol=row['symbol'])
                if found.get('hits'):
                    rag_context = found
            except ValueError:
                rag_context = None
        if rag_context is not None:
            job=engine.research.start_chat(row,engine.ai,engine.region,request,engine.data_sources,rag_context=rag_context)
        else:
            job=engine.research.start_chat(row,engine.ai,engine.region,request,engine.data_sources)
    except (ValueError,TypeError) as exc:
        raise Problem(str(exc))
    def send(event,payload):
        handler.wfile.write(('event: '+event+'\ndata: '+json.dumps(payload,ensure_ascii=False,allow_nan=False)+'\n\n').encode())
        handler.wfile.flush()
    finished=False
    try:
        handler.send_response(200)
        handler.send_header('Content-Type','text/event-stream; charset=utf-8')
        handler.send_header('Cache-Control','no-store')
        handler.send_header('X-Accel-Buffering','no')
        handler.send_header('Connection','close')
        handler.send_header('X-Content-Type-Options','nosniff')
        handler.end_headers();handler.close_connection=True
        send('started',{'id':job['id'],'mode':'agents','symbol':row['symbol'],'timeframe':request['timeframe']})
        if rag_context is not None:
            send('citations',{'retrievalMode':rag_context['retrievalMode'],'fallbackReason':rag_context.get('fallbackReason',''),'hits':rag_context['hits']})
        reports,stage={},None
        while True:
            job=engine.research.get(job['id'])
            if job['stage']!=stage:
                stage=job['stage'];send('stage',{'stage':stage})
            for name,text in job.get('reports',{}).items():
                if not isinstance(text,str) or text==reports.get(name):continue
                send('section',{'name':name,'reset':True})
                # Stream completed public stage reports, not private model reasoning.
                for offset in range(0,len(text),180):send('delta',{'name':name,'text':text[offset:offset+180]})
                reports[name]=text
                send('section_done',{'name':name})
            if job['status'] in ('complete','failed','canceled'):
                send('done',{'status':job['status'],'rating':job.get('rating'),'error':job.get('error',''),'evidence':job.get('evidence',{})})
                finished=True;break
            send('heartbeat',{})
            time.sleep(1)
    except (BrokenPipeError,ConnectionResetError,OSError):
        pass
    except Exception:
        try:send('error',{'error':'追问流中断，请重试。已完成的阶段仍可查看。'})
        except OSError:pass
    finally:
        if not finished:engine.research.cancel(job['id'])
