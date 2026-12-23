// Controlled native-media events exercise the real React live player. TV
// measurements separately establish startup latency and actual playback.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const output=process.env.LIVE_TEST_OUTPUT || '/tmp/bili-live-loading';
const base=process.env.LIVE_BASE_URL || 'http://127.0.0.1:5173';
await mkdir(output,{recursive:true});
const browser=await chromium.launch();
const results=[];
async function test(name,fn,mode='normal') {
 if(process.env.LIVE_FILTER&&!new RegExp(process.env.LIVE_FILTER).test(name))return;
 const context=await browser.newContext({viewport:{width:1920,height:1080},serviceWorkers:'block'});
 await context.routeWebSocket('**/*',socket=>socket.close());
 await context.addInitScript(()=>{
  delete window.webOS;
  localStorage.setItem('bili_settings',JSON.stringify({language:'zh',liveQn:10000,danmaku:false}));
  window.__sources=[];
  HTMLMediaElement.prototype.canPlayType=()=> 'probably';
  HTMLMediaElement.prototype.play=()=>Promise.resolve();
  HTMLMediaElement.prototype.pause=()=>{};
  HTMLMediaElement.prototype.load=()=>{};
  Object.defineProperty(HTMLMediaElement.prototype,'src',{configurable:true,get(){return this.__src||'';},set(v){this.__src=v;window.__sources.push(v);}});
 });
 const page=await context.newPage();page.setDefaultTimeout(6000);
 let infoCalls=0;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin===new URL(base).origin){
   if(mode==='danmaku' && u.pathname==='/src/api/client.js'){
    const response=await route.fetch(),source=await response.text();
    const marker='export function danmakuSubscribe(params, onDanmaku, onEvent) {';
    assert.ok(source.includes(marker));
    const info='export async function getDanmuInfo(realRoomId) {';
    assert.ok(source.includes(info));
    return route.fulfill({response,body:source.replace(marker,marker+' window.__testLiveSubCount=(window.__testLiveSubCount||0)+1; window.__testLivePush=onDanmaku; return () => { delete window.__testLivePush; };').replace(info,info+' return {data:{token:"local-test-only",host_list:[]}};')});
   }
   return route.continue();
  }
  if(u.port==='9528')return route.abort();
  if(mode==='danmaku' && u.pathname.endsWith('/getDanmuInfo'))return route.fulfill({json:{code:0,data:{token:'local-test-only',host_list:[]}}});
  if(u.pathname.endsWith('/getRoomPlayInfo')) {
   infoCalls++;
   if(mode==='empty')return route.fulfill({json:{code:0,data:{}}});
   const qn=Number(u.searchParams.get('qn')||250);
   const ladder=mode==='ladder'?[10000,400,250,150,80]:[10000,250];
   return route.fulfill({json:{code:0,data:{playurl_info:{playurl:{g_qn_desc:[{qn:10000,desc:'原画'},{qn:250,desc:'超清'}],stream:[{format:['ts','fmp4'].map(format=>({format_name:format,codec:[{codec_name:'avc',current_qn:qn,accept_qn:ladder,base_url:`/${format}.m3u8`,url_info:[{host:'https://live.bilivideo.com',extra:`?qn=${qn}`},{host:'https://backup.bilivideo.com',extra:`?qn=${qn}&signed=backup`}]}]}))}]}}}}});
  }
  return route.fulfill({json:{code:0,data:{}}});
 });
 try {
  await page.goto(base);await page.waitForFunction(()=>!!window.__openLive);
  await fn(page,()=>infoCalls);
  results.push({name,pass:true});console.log('PASS',name);
 }catch(e){results.push({name,pass:false,error:e.message});console.log('FAIL',name,e.message.split('\n')[0]);await page.screenshot({path:`${output}/failure-${results.length}.png`});}
 finally{await context.close();}
}
const open=page=>page.evaluate(()=>window.__openLive({roomid:1,title:'直播加载验证'}));
const loaded=page=>page.waitForFunction(()=>window.__sources.length>0);
await test('live danmaku settings apply immediately without reconnect and restore remote focus',async(page,calls)=>{
 await page.evaluate(()=>localStorage.setItem('bili_settings',JSON.stringify({...JSON.parse(localStorage.bili_settings),danmakuTop:false,danmakuBottom:false,danmakuColor:false,danmakuMask:true})));
 await open(page);await loaded(page);await page.waitForFunction(()=>!!window.__testLivePush);
 await page.evaluate(()=>document.querySelector('video').dispatchEvent(new Event('playing')));
 await page.keyboard.press('Enter'); // enable live overlay
 await page.evaluate(()=>window.__testLivePush('before'));
 const actual=page.locator('.player-page > div > .danmaku-container .danmaku-item').filter({hasText:'before'});
 await actual.waitFor();assert.equal(await actual.evaluate(e=>getComputedStyle(e).fontSize),'28px');
 await page.keyboard.press('ArrowDown');for(let i=0;i<3;i++)await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
 await page.getByRole('dialog',{name:'弹幕设置'}).waitFor();
 assert.equal(await page.locator('.dm-setting-row').count(),10);
 assert.equal(await page.getByRole('button',{name:/弹幕行间距/}).count(),1);
 assert.equal(await page.getByRole('status').count(),0,'no unsupported mask loading status in live');
 await page.keyboard.press('Enter');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuScale),1.3);
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.keyboard.press('ArrowUp');await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuOpacity),1,'cancel does not save');
 // Line spacing is independent of density and must apply without reconnecting.
 await page.getByRole('button',{name:/弹幕行间距/}).click();
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuGap),2);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmakuDensity),24);
 const merge=page.getByRole('button',{name:/合并重复弹幕/});
 assert.equal(await merge.locator('strong').innerText(),'关');
 await merge.click();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.bili_settings));
 assert.equal(saved.danmakuMerge,true);
 for(const key of ['danmakuTop','danmakuBottom','danmakuColor'])assert.equal(saved[key],false,'live preserves hidden VOD preference');assert.equal(saved.danmakuMask,true);
 await page.waitForTimeout(1500);
 await page.screenshot({path:`${output}/live-danmaku-settings.png`});
 await page.keyboard.press('Escape');await page.locator('.dm-settings').waitFor({state:'detached'});
 assert.equal(await page.locator('.player-control.focused').innerText(),'弹幕设置');
 await page.evaluate(()=>window.__testLivePush('after'));
 const after=page.locator('.danmaku-item').filter({hasText:'after'});
 assert.deepEqual(await after.allTextContents(),['after']);
 const original=await after.elementHandle();
 for(const n of [2,3]){
  await page.evaluate(()=>window.__testLivePush('after'));
  await page.waitForFunction(({item,n})=>item.isConnected && item.textContent==='after ×'+n,{item:original,n});
  assert.equal(await after.count(),1);
  const box=await after.boundingBox();
  assert.ok(Math.abs(box.x+box.width/2-960)<=1,'live repeats also stay centered');
 }
 assert.equal(await after.evaluate(e=>getComputedStyle(e).fontSize),'36px');
 assert.equal(calls(),1);assert.equal(await page.evaluate(()=>window.__sources.length),1);
 assert.equal(await page.evaluate(()=>window.__testLiveSubCount),1,'settings do not restart the chat subscription');
 await page.keyboard.press('Enter');await page.getByRole('dialog',{name:'弹幕设置'}).waitFor();
 assert.match(await page.locator('.dm-setting-row').first().innerText(),/大/);
 assert.equal(await merge.locator('strong').innerText(),'开');
 // Closing by pointer must not bubble into the video's toggle handler.
 await page.getByRole('dialog').getByRole('button',{name:'返回',exact:true}).click();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.bili_settings).danmaku),true);
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');await page.locator('video').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>!!window.__testLivePush),false);
},'danmaku');
await test('one request selects fast HLS without lowering saved quality',async(page,calls)=>{
 await open(page);await loaded(page);await page.waitForTimeout(200);
 assert.equal(calls(),1,'stream and quality ladder must share one response');
 assert.match(await page.evaluate(()=>window.__sources[0]),/fmp4\.m3u8\?qn=10000/);
});
await test('loading remains until actual playing event',async page=>{
 await open(page);await loaded(page);
 assert.equal(await page.locator('.loading').count(),1);
 await page.screenshot({path:`${output}/live-loading.png`});
 await page.evaluate(()=>document.querySelector('video').dispatchEvent(new Event('playing')));
 await page.waitForFunction(()=>!document.querySelector('.loading'));
});
await test('unsupported fast HLS falls back to TS at the same quality',async page=>{
 await page.clock.install();await open(page);await loaded(page);
 await page.evaluate(()=>{const v=document.querySelector('video');Object.defineProperty(v,'error',{configurable:true,value:{code:4,message:'unsupported container'}});v.dispatchEvent(new Event('error'));});
 await page.clock.runFor(1000);
 await page.waitForFunction(()=>window.__sources.length===2);
 const sources=await page.evaluate(()=>window.__sources);
 assert.match(sources[0],/fmp4\.m3u8\?qn=10000/);assert.match(sources[1],/ts\.m3u8\?qn=10000/);
});
await test('startup timeout cannot remain black indefinitely',async page=>{
 await page.clock.install();await open(page);await loaded(page);
 for(let i=0;i<4;i++){await page.clock.runFor(14000);await page.waitForTimeout(100);}
 await page.getByText('加载失败，按确认重试',{exact:true}).waitFor();
 assert.equal(await page.locator('.loading').count(),0);
 assert.ok(await page.evaluate(()=>window.__sources.length)<=3,'bounded initial attempts');
 await page.screenshot({path:`${output}/live-retry.png`});
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.__sources.length===4);
});
await test('decode fallback keeps the original quality preference',async page=>{
 await page.clock.install();await open(page);await loaded(page);
 await page.evaluate(()=>{const v=document.querySelector('video');Object.defineProperty(v,'error',{configurable:true,value:{code:3,message:'decode failed'}});v.dispatchEvent(new Event('error'));});
 await page.clock.runFor(1000);
 await page.waitForFunction(()=>window.__sources.length===2);
 assert.match(await page.evaluate(()=>window.__sources[1]),/qn=250/);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bili_settings')).liveQn),10000);
});
await test('exit cancels a queued live retry',async(page,calls)=>{
 await page.clock.install();await open(page);await loaded(page);
 await page.evaluate(()=>document.querySelector('video').dispatchEvent(new Event('error')));
 await page.keyboard.press('Backspace');
 await page.clock.runFor(20000);
 assert.equal(calls(),1);assert.equal(await page.locator('video').count(),0);
});
await test('startup budget preserves every decoder quality rung',async page=>{
 await page.clock.install();await open(page);await loaded(page);
 for(let i=0;i<4;i++) {
  await page.evaluate(()=>{const v=document.querySelector('video');Object.defineProperty(v,'error',{configurable:true,value:{code:3}});v.dispatchEvent(new Event('error'));});
  await page.clock.runFor(4000);
  await page.waitForFunction(n=>window.__sources.length===n,i+2);
 }
 assert.match(await page.evaluate(()=>window.__sources[4]),/qn=80/);
},'ladder');
await test('late stream response after exit cannot attach media',async page=>{
 // Pressing Back before React commits the room never exercises a late response.
 // Hold the actual request until the live player has unmounted.
 let release;
 const gate = new Promise(resolve => { release = resolve; });
 const pattern = '**/getRoomPlayInfo?**';
 await page.route(pattern, async route => { await gate; await route.fallback(); });
 try {
  const pending = page.waitForRequest(pattern);
  await open(page);
  await pending;
  await page.keyboard.press('Backspace');
  await page.locator('.player-page').waitFor({state:'detached'});
  const result = page.waitForResponse(pattern);
  release();
  await (await result).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.deepEqual(await page.evaluate(()=>window.__sources),[]);
 } finally { release(); }
});
await test('empty play info ends with retryable error',async page=>{
 await page.clock.install();await open(page);
 for(let i=0;i<4;i++){await page.clock.runFor(4000);await page.waitForTimeout(100);}
 await page.getByText('加载失败，按确认重试',{exact:true}).waitFor();
 assert.equal(await page.locator('.loading').count(),0);
},'empty');
await test('network recovery uses fresh signed backup at unchanged format and quality',async(page,calls)=>{
 await page.clock.install();await open(page);await loaded(page);
 await page.evaluate(()=>{const v=document.querySelector('video');v.dispatchEvent(new Event('playing'));Object.defineProperty(v,'error',{configurable:true,value:{code:2}});v.dispatchEvent(new Event('error'));});
 await page.clock.runFor(1000);await page.waitForFunction(()=>window.__sources.length===2);
 const sources=await page.evaluate(()=>window.__sources);
 assert.match(sources[1],/backup\.bilivideo\.com.*fmp4\.m3u8\?qn=10000&signed=backup/);
 assert.equal(calls(),2,'refresh signed URL on recovery');
});
await test('unbuffered live stall retries within eight seconds',async page=>{
 await page.clock.install();await open(page);await loaded(page);
 await page.evaluate(()=>{const v=document.querySelector('video');Object.defineProperty(v,'paused',{configurable:true,value:false});Object.defineProperty(v,'currentTime',{configurable:true,value:2});v.dispatchEvent(new Event('playing'));});
 await page.clock.runFor(8000);await page.waitForTimeout(100);
 assert.equal(await page.evaluate(()=>window.__sources.length),2);
});
await test('short live stall and deliberate pause do not reconnect',async page=>{
 await page.clock.install();await open(page);await loaded(page);
 await page.evaluate(()=>{const v=document.querySelector('video');Object.defineProperty(v,'paused',{configurable:true,value:false});Object.defineProperty(v,'currentTime',{configurable:true,value:2});v.dispatchEvent(new Event('playing'));});
 await page.clock.runFor(4000);
 assert.equal(await page.evaluate(()=>window.__sources.length),1);
 await page.evaluate(()=>Object.defineProperty(document.querySelector('video'),'paused',{configurable:true,value:true}));
 await page.clock.runFor(20000);assert.equal(await page.evaluate(()=>window.__sources.length),1);
});
await test('buffered decoder stall gets longer grace than empty buffer',async page=>{
 await page.clock.install();await open(page);await loaded(page);
 await page.evaluate(()=>{const v=document.querySelector('video');Object.defineProperties(v,{paused:{configurable:true,value:false},currentTime:{configurable:true,value:2},buffered:{configurable:true,value:{length:1,start:()=>0,end:()=>12}}});v.dispatchEvent(new Event('playing'));});
 await page.clock.runFor(11000);assert.equal(await page.evaluate(()=>window.__sources.length),1);
 await page.clock.runFor(3000);await page.waitForFunction(()=>window.__sources.length===2);
});
await test('failed-host preference expires and never permanently bans primary',async page=>{
 await page.clock.install();await open(page);await loaded(page);
 const fail=()=>page.evaluate(()=>{const v=document.querySelector('video');v.dispatchEvent(new Event('playing'));Object.defineProperty(v,'error',{configurable:true,value:{code:2}});v.dispatchEvent(new Event('error'));});
 await fail();await page.clock.runFor(1000);await page.waitForFunction(()=>window.__sources.length===2);
 assert.match(await page.evaluate(()=>window.__sources[1]),/backup\.bilivideo/);
 await page.evaluate(()=>document.querySelector('video').dispatchEvent(new Event('playing')));
 await page.clock.runFor(61000);await fail();await page.clock.runFor(1000);await page.waitForFunction(()=>window.__sources.length===3);
 assert.match(await page.evaluate(()=>window.__sources[2]),/proxy\/live\.bilivideo/);
});
await test('Nerd live panel is opt-in and never invents native transfer counts',async page=>{
 await open(page);await loaded(page);
 assert.equal(await page.locator('.nerd-info').count(),0);
 await page.keyboard.press('Escape');
 await page.evaluate(()=>window.__appStorage.setSettings({...window.__appStorage.getSettings(),nerdInfo:true}));
 await open(page);await page.waitForSelector('.nerd-info');
 const text=await page.locator('.nerd-info').innerText();
 assert.match(text,/媒体下载：—/);assert.match(text,/音频编码：—/);
});
await test('live top bar displays wall clock clear of LIVE badge and chat rail',async page=>{
 await open(page);await loaded(page);
 await page.evaluate(()=>document.querySelector('video').dispatchEvent(new Event('playing')));
 await page.keyboard.press('ArrowUp');
 await page.waitForSelector('.player-top-bar-live:not(.hidden)');
 const clockText=await page.locator('.player-top-bar-live .player-clock-time').textContent();
 assert.match(clockText,/^\d{2}:\d{2}$/);
 const before=await page.locator('.player-top-bar-live .player-top-clock').boundingBox();
 assert.ok(before.x+before.width<1920-90,'wall clock leaves room for LIVE badge');
 for(let i=0;i<2;i++)await page.keyboard.press('ArrowRight');
 await page.keyboard.press('Enter');
 await page.waitForTimeout(100);
 const after=await page.locator('.player-top-bar-live .player-top-clock').boundingBox();
 assert.ok(after.x+after.width<=1500,'wall clock shifts left of chat rail when interact is on');
});
await browser.close();await writeFile(`${output}/results.json`,JSON.stringify(results,null,2));
console.log(`${results.filter(r=>r.pass).length}/${results.length} live loading tests passed`);
process.exitCode=results.some(r=>!r.pass)?1:0;
