// Browser failure-path tests with the real React player/API and a controlled
// decoder. Actual decoding is covered separately by the simulator + TV suites.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const baseURL = process.env.LOADING_BASE_URL || 'http://127.0.0.1:5173';
const output = process.env.LOADING_TEST_OUTPUT || '/tmp/bili-player-loading';
await mkdir(output, { recursive:true });
const browser = await chromium.launch();
const results = [];
const stub = `class Player {
 static isBrowserSupported(){return true}
 async attach(v){this.video=v}
 async unload(initializeMediaSource=true){window.__probe.unloads=(window.__probe.unloads||0)+1;window.__probe.unloading=true;if(window.__holdUnload)await new Promise(r=>window.__releaseUnload=r);if(window.__nativeClock){window.__nativeClock.position=0;window.__nativeClock.paused=true}this.video.__fixtureSrc='';Object.defineProperty(this.video,'readyState',{configurable:true,get:()=>0});window.__probe.unloading=false}
 configure(config){window.__probe.configs=(window.__probe.configs||[]).concat(config)} addEventListener(n,f){(this.events||(this.events={}))[n]=f} getNetworkingEngine(){return this.net||(this.net={registerRequestFilter(f){this.request=f},registerResponseFilter(f){this.response=f},addEventListener(n,f){this.retry=f}})}
 getVariantTracks(){return []} retryStreaming(){window.__probe.retries++;return true} getStats(){return {}}
 async load(url,position,mime){const stalePausedNative=window.__mode==='native-speed-paused-boundary'&&this.video.__fixtureSrc?.startsWith('http')&&this.video.paused&&this.video.readyState>=1;if(window.__probe.unloading)window.__probe.loadDuringUnload=true;window.__probe.loads++;window.__probe.mimes.push(mime);
 if(window.__mode==='runtime-media'&&window.__probe.loads===2)await new Promise(resolve=>window.__releasePausedRecovery=resolve);
 if(window.__mode==='quality-restore'&&window.__probe.loads===2)throw Object.assign(new Error('network failed'),{category:1});
 const mpd=await (await fetch(url)).text();window.__probe.mpds.push(mpd);window.__probe.positions.push(position);
 if(window.__mode==='codec-fallback' && /codecs="hvc1/.test(mpd)){this.events.error({detail:{category:3,code:3016,severity:2}});throw Object.assign(new Error('HEVC decode failed'),{category:3});}
 if(window.__mode==='premium-fallback' && /codecs="(ec-3|fLaC)"/.test(mpd)) throw Object.assign(new Error('unsupported decoder'),{category:3});
 if(window.__mode==='dolby-fallback' && /codecs="dvh1/.test(mpd)) throw Object.assign(new Error('DV decoder failed'),{category:3}); if(window.__mode==='cancel') return new Promise((r,j)=>{this.reject=j});
 if(window.__mode.startsWith('denied-segment-')){
   const reps=new DOMParser().parseFromString(mpd,'application/xml').querySelectorAll('Representation');
   const filtered=Array.from(reps,rep=>{const req={uris:Array.from(rep.querySelectorAll('BaseURL'),el=>el.textContent)};this.net.request(1,req);return req.uris[0]});
   (window.__probe.chosen||(window.__probe.chosen=[])).push(filtered);
   const uri=filtered[1];
   const switching = window.__mode.startsWith('denied-segment-switch-');
   const low = reps[0].getAttribute('id') === '16';
   if (low && window.__mode==='denied-segment-switch-exit') await new Promise(resolve => window.__releaseSwitch=resolve);
   const denied = low && (window.__mode==='denied-segment-switch-rollback'||window.__mode==='denied-segment-switch-unavailable');
   const lost = window.__mode==='denied-segment-switch-unavailable' && window.__probe.loads > 2;
   if (denied || lost || (switching && low && uri.includes('/primary-audio'))) {
     const status = window.__mode==='denied-segment-switch-fresh' ? 401 : 403;
     throw Object.assign(new Error('audio denied'),{code:1001,category:1,severity:2,data:[uri,status,'',{},1]});
   }
   if(uri.includes('/primary-audio?sign=old')||(window.__mode==='denied-segment-host-persistent'&&uri.includes('/media.bilivideo.com/primary-audio'))||(window.__mode==='denied-segment-auto-mirror'&&uri.includes('upos-sz-mirrorcosov.bilivideo.com')))throw Object.assign(new Error('media denied'),{code:1001,category:1,severity:2,data:[uri,403,'',{},1]});
 }
 if(window.__mode==='network') throw Object.assign(new Error('network unavailable'),{code:1001,category:1});
 if(window.__mode==='retry'&&window.__probe.loads===1) throw Object.assign(new Error('transient network'),{code:1001,category:1});
 if(window.__mode==='trace-media'){
 this.net.request(1,{uris:['https://media.bilivideo.com/video']});
 this.net.retry({error:{code:1001,data:['https://media.bilivideo.com/video',502,'secret',{},1]}});
 await new Promise(r=>setTimeout(r,400));
 this.net.response(1,{timeMs:400,uri:'https://media.bilivideo.com/video'}, {stream:{type:'video'}});
 this.video.dispatchEvent(new Event('loadedmetadata'));
 this.events?.segmentappended?.({contentType:'video'});
 await new Promise(r=>setTimeout(r,650));
 }
 if(window.__mode==='native-speed-paused-boundary'&&window.__nativeClock){window.__nativeClock.position=stalePausedNative?0:position||0;Object.defineProperty(this.video,'currentTime',{configurable:true,get:()=>window.__nativeClock.position,set:value=>window.__nativeClock.position=value});}else Object.defineProperty(this.video,'currentTime',{configurable:true,get:()=>1,set:()=>{}});
 Object.defineProperty(this.video,'duration',{configurable:true,get:()=>100});
 // Match the normal media lifecycle: metadata arrives before frame data.
 // The paused-native mode deliberately delays metadata to exercise recovery.
 const ready=()=>{Object.defineProperty(this.video,'readyState',{configurable:true,get:()=>4});if(window.__mode!=='native-speed-paused-boundary'&&window.__mode!=='trace-media')this.video.dispatchEvent(new Event('loadedmetadata'));this.video.dispatchEvent(new Event('loadeddata'));if(window.__mode==='native-speed-paused-boundary')this.video.dispatchEvent(new Event('loadedmetadata'));};
 if(window.__mode.startsWith('frame-'))window.__releaseFrame=ready;else ready();
 }
 async destroy(){this.reject?.(Object.assign(new Error('load interrupted'),{code:7000}));window.__probe.destroyed++}
}
export default {Player,polyfill:{installAll(){}}};`;
async function run(name, mode, fn, scale) {
 if(process.env.LOADING_FILTER&&!new RegExp(process.env.LOADING_FILTER).test(name))return;
 const pgcSuccess=mode==='pgc-success'||mode==='follow-pgc';
 const context=await browser.newContext({viewport:{width:1920,height:1080},serviceWorkers:'block'});
 await context.routeWebSocket('**/*',socket=>socket.close());
 await context.addInitScript(({mode,scale})=>{
   delete window.webOS;window.__mode=mode;window.__probe={loads:0,destroyed:0,retries:0,mpds:[],positions:[],mimes:[]};
   localStorage.setItem('bili_settings',JSON.stringify({language:mode.startsWith('subtitle-lifecycle')?'en':'zh',uiScale:scale?.ui||1,gridCols:3,subtitle:true,danmaku:!mode.startsWith('subtitle-lifecycle'),subtitleScale:scale?.sub||1,danmakuScale:scale?.dm||1,quality:80,qualityMode:'manual',nerdInfo:mode==='nerd'&&JSON.parse(localStorage.getItem('bili_settings')||'{}').nerdInfo===true}));
   if(mode==='denied-segment-auto-mirror') localStorage.setItem('bili_cdn_health_v1',JSON.stringify({version:1,entries:{'upos-sz-mirrorcosov.bilivideo.com':{ok:true,at:Date.now(),rateMbps:50}}}));
   if(mode.startsWith('member-')){const settings=JSON.parse(localStorage.getItem('bili_settings'));delete settings.qualityMode;localStorage.setItem('bili_settings',JSON.stringify(settings));}
   if(mode.startsWith('member-')||mode.startsWith('layout')||mode.startsWith('follow'))localStorage.setItem('bili_auth',JSON.stringify({SESSDATA:'fixture'}));
   localStorage.setItem('bili_perfopt',JSON.stringify({prefetchPage:false,warmPlayer:false}));
   HTMLMediaElement.prototype.play=function(){if(this.readyState>=2)this.dispatchEvent(new Event('playing'));return Promise.resolve()};
   if (/premium|dolby|codec|resolution/.test(mode)) MediaSource.isTypeSupported=type=>!type.includes('av01');
 },{mode,scale});
 const page=await context.newPage();page.setDefaultTimeout(7000);
 const calls={playurl:0,info:0,meta:0,extras:0,events:[]};
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/src/player/playbackHealth.js') healthModules.set(page, u.href);
  if(u.pathname.includes('shaka-player')) { if(mode==='startup-overlap')await new Promise(r=>setTimeout(r,650));calls.events.push({type:'shaka',at:Date.now()});return route.fulfill({contentType:'application/javascript',body:stub}); }
  if(u.origin===new URL(baseURL).origin) {
    if(mode==='layout-legacy' && /\.css$/.test(u.pathname)) {
      const response=await route.fetch();
      return route.fulfill({response,body:(await response.text()).replace('@supports not (display: grid)','@supports (display: grid)')});
    }
    return route.continue();
  }
  if(u.port==='9528')return route.abort();
  if(calls.fail)return route.abort();
  let data={};
  if(u.pathname.endsWith('/x/relation'))data={attribute:0};
  if(u.pathname.endsWith('/x/relation/modify')) { calls.follow=(calls.follow||0)+1; const form=new URLSearchParams(route.request().postData()); assert.equal(form.get('fid'),'1'); assert.equal(form.get('act'),'1'); }
  if(u.pathname.endsWith('/nav'))data={...(mode.startsWith('member-')?{isLogin:true,uname:'Member fixture',mid:1,vipStatus:1,vipType:2}:{}),wbi_img:{img_url:'https://a/abcdefghijklmnopqrstuvwxyz123456.png',sub_url:'https://a/abcdefghijklmnopqrstuvwxyz123456.png'}};
  if(mode==='follow-pgc' && u.pathname.endsWith('/nav'))Object.assign(data,{isLogin:true,uname:'Series fixture',mid:1});
  if(u.pathname.endsWith('/view')){calls.info++;calls.events.push({type:'view',at:Date.now()});if(mode==='slow-info')await new Promise(r=>setTimeout(r,1200));data={aid:1,cid:2,bvid:'BVtest',pages:mode==='startup-part'?[{cid:2},{cid:3}]:[{cid:2}],title:mode.startsWith('layout')?'日本有钱人的小别墅能有多离谱！超迷你设计成这样就问你敢住吗':'加载回归',owner:{mid:1,name:mode.startsWith('layout')?'11区小豪的故事':'测试'},pubdate:1790323200,stat:{}};}
  if(u.pathname.endsWith('/playurl')){
    if(mode==='pgc-region') { calls.playurl++; return route.fulfill({json:{code:-10403,result:{}}}); }
    if(mode==='pgc-voucher') { calls.playurl++; return route.fulfill({json:{code:0,result:{video_info:{v_voucher:'private'}}}}); }
    if(mode==='quality-voucher' && calls.playurl>0) { calls.playurl++; return route.fulfill({json:{code:0,data:{v_voucher:'private'}}}); }
    if(mode==='risk-voucher') { calls.playurl++; return route.fulfill({json:{code:0,data:{v_voucher:'private'}}}); }
    calls.playurl++;(calls.requestedQualities||(calls.requestedQualities=[])).push(Number(u.searchParams.get('qn')));calls.events.push({type:'playurl',cid:u.searchParams.get('cid'),at:Date.now()});if(mode.startsWith('startup'))await new Promise(r=>setTimeout(r,500));
    const qn=pgcSuccess||mode.startsWith('denied-segment-switch-')||mode==='quality-restore'||mode.startsWith('native-speed')?Number(u.searchParams.get('qn')||80):mode==='resolution-8k'?127:mode==='codec-fallback'?120:mode.startsWith('dolby')?126:80;
    data={quality:qn,accept_quality:[qn,16],dash:{duration:100,video:[{id:qn,bandwidth:1000,baseUrl:'https://media.bilivideo.com/video',codecs:qn===126?'hvc1.2.4.L156.90':'avc1.640028',width:1920,height:1080,frameRate:mode==='dolby-120'?'120000/1001':mode==='dolby-unknown'?'':'60000/1001',SegmentBase:{Initialization:'0-51',indexRange:'52-70'}}],audio:[]}};
    if(mode.startsWith('denied-segment-')) {
      const fresh=mode==='denied-segment-switch-fresh'||(mode==='denied-segment-renewed'||mode==='denied-segment-host-persistent')&&calls.playurl>1;
      data.dash.audio=[{id:30280,codecs:'mp4a.40.2',bandwidth:1000,mimeType:'audio/mp4',
        baseUrl:mode==='denied-segment-auto-mirror'
          ?'https://upos-sz-mirrorali.bilivideo.com/upgcxcode/audio.m4s?sign=native'
          :'https://media.bilivideo.com/primary-audio?sign='+(fresh?'new':'old'),
        backupUrl:mode==='denied-segment-auto-mirror'?[]:['https://backup.bilivideo.com/audio?sign=backup%2Fonly&part=1'],
        SegmentBase:{Initialization:'0-1',indexRange:'2-3'}}];
    }
    if(mode.startsWith('member-')) {
      const requested=Number(u.searchParams.get('qn'));data.quality=requested===80?80:120;data.accept_quality=mode==='member-tall'?[127,126,125,120,116,112,100,80,74,64,32,16]:[120,80];
      data.dash.video=[{...data.dash.video[0],id:120,width:3840,height:2160},{...data.dash.video[0],id:80}];
    }
    if(mode==='dolby-signed-route') {
      data.dash.video[0].baseUrl='https://upos-sz-mirrorcosov.bilivideo.com/upgcxcode/video?upsig=primary';
      data.dash.video[0].backupUrl=['https://upos-sz-mirrorhwo1.bilivideo.com/upgcxcode/native/video?upsig=native%2Bsignature'];
    }
    if(mode==='resolution-8k') {
      data.dash.video[0]={...data.dash.video[0],codecs:'hvc1.1.6.L180.90',width:7680,height:4320};
      data.dash.video.push({...data.dash.video[0],id:125,codecs:'hvc1.2.4.L153.90',width:3840,height:2160});
    }
    if(mode==='codec-fallback') {
      data.dash.video[0].bandwidth=17000000;
      data.dash.video.push({...data.dash.video[0],codecs:'hvc1.1.6.L153.90',bandwidth:7800000});
    }
    if(mode.startsWith('premium')) {
      const rep=(id,codecs)=>({id,codecs,mimeType:'audio/mp4',bandwidth:1000,baseUrl:'https://media.bilivideo.com/audio',SegmentBase:{Initialization:'0-1',indexRange:'2-3'}});
      data.dash.dolby={audio:[rep(30250,'ec-3')]};data.dash.flac={audio:rep(30251,'fLaC')};data.dash.audio=[rep(30280,'mp4a.40.2')];
      data.dash.video.push({...data.dash.video[0],codecs:'av01.0.08M.08',bandwidth:100000});
    }
  }
  if(u.pathname.endsWith('/video')&&mode.startsWith('dolby')) {
    if(mode==='dolby-signed-route') {
      const signed=u.pathname.includes('/native/video')&&u.search==='?upsig=native%2Bsignature';
      calls.dolbyProbeSigned=signed;
      if(!signed)return route.fulfill({status:403,body:''});
    }
    const init=Buffer.from('000000006876633100000000687663430000000000000020647676430100104d4000000000000000000000000000000000000000','hex');
    return route.fulfill({status:206,body:init,headers:{'content-range':`bytes 0-${init.length-1}/1000`,'content-length':String(init.length),'access-control-allow-origin':'*','access-control-expose-headers':'Content-Range, Content-Length'}});
  }
  if(/videoshot|list.so|archive\/related/.test(u.pathname))calls.extras++;
  if(u.pathname.endsWith('/v2')&&mode.startsWith('follow-settings-delayed'))await new Promise(resolve=>calls.releaseSettingsMetadata=resolve);
  if(u.pathname.endsWith('/v2')) { calls.meta++;calls.events.push({type:'meta-start',cid:u.searchParams.get('cid'),at:Date.now()});if(mode.startsWith('startup'))await new Promise(r=>setTimeout(r,500));calls.events.push({type:'meta-end',at:Date.now()});if(mode==='startup-meta-error' && calls.meta===1)return route.fulfill({json:{code:-352}});data={last_play_cid:mode==='startup-part'?3:2,last_play_time:12000,subtitle:{subtitles:[{lan:'zh-CN',lan_doc:'中文',subtitle_url:'https://aisubtitle.hdslb.com/test.json'}]}}; }
  if(u.pathname.endsWith('/test.json')){
   if(mode==='subtitle-lifecycle-body')await new Promise(r=>calls.releaseSubtitle=r);
   return route.fulfill({json:{body:mode.startsWith('subtitle-lifecycle')?Array.from({length:800},(_,i)=>({from:i,to:i+.99,content:'稳定字幕 '+i})):[{from:0,to:20,content:'字幕字号验证'}]}});
  }
  if(u.pathname.endsWith('/translate_a/t')){
   const texts=new URLSearchParams(route.request().postData()).getAll('q');
   if(texts[0]?.startsWith('稳定字幕')){
    calls.translations=(calls.translations||0)+1;
    if(mode==='subtitle-lifecycle-batches'&&!calls.translationReleased)await new Promise(r=>(calls.releaseTranslations||(calls.releaseTranslations=[])).push(r));
   }
   return route.fulfill({json:texts.map(text=>'EN:'+text)});
  }
  if(u.pathname.endsWith('/list.so'))return route.fulfill({contentType:'text/xml',body:'<i><d p="1,1,28,16777215,0,0,0,0">弹幕字号验证</d></i>'});
  if(u.pathname.endsWith('/archive/related') && mode.startsWith('layout'))data=Array.from({length:30},(_,i)=>({bvid:'BVrelated'+i,title:'推荐视频 '+i,owner:{name:'测试UP'},duration:553}));
  if(u.pathname.endsWith('/x/v2/reply')) data={page:{count:3},replies:Array.from({length:3},(_,i)=>({rpid:i+1,member:{uname:'测试用户'},content:{message:'评论内容 '+i},like:1}))};
  if(pgcSuccess && u.pathname.endsWith('/playurl')) {
    assert.ok(u.pathname.endsWith('/pgc/player/web/v2/playurl'));
    return route.fulfill({json:{code:0,result:{video_info:data}}});
  }
  return route.fulfill({json:{code:0,data}});
 });
 try {await page.goto(baseURL);await page.waitForFunction(()=>!!window.__openVideo);await fn(page,calls);assert.ok((await page.evaluate(()=>window.__probe.mimes)).every(m=>'application/dash+xml'===m),'every generated MPD load, including recovery, supplies DASH MIME');results.push({name,pass:true});console.log('PASS',name);}
 catch(e){results.push({name,pass:false,error:e.message});console.log('FAIL',name,e.message.split('\n')[0]);await page.screenshot({path:`${output}/failure-${results.length}.png`});}
 finally{await context.close();}
}
// Keep the exact Vite module URL even when the test clock replaces performance.
const healthModules = new WeakMap();
const report = page => page.evaluate(async url => (await import(url)).getPlaybackReport(), healthModules.get(page));
const open=page=>page.evaluate(()=>window.__openVideo({bvid:'BVtest',resumeMode:'none'}));
async function openSetting(page, id) {
 if (await page.locator('.ctrl-popup').count()) await page.keyboard.press('Escape');
 if (!await page.locator('.player-more-panel:not(.ctrl-popup)').count()) {
  if (await page.locator('.player-controls.hidden').count()) await page.keyboard.press('ArrowUp');
  await page.locator('.player-btns [data-control="settings"]').click();
 }
 await page.locator('.player-more-panel:not(.ctrl-popup) [data-control="'+id+'"]').click();
 await page.locator('.'+id+'-popup').waitFor();
}
async function leavePlayer(page) {
 for(let i=0;i<4 && await page.locator('.player-page').count();i++){
  await page.keyboard.press('Escape');await page.waitForTimeout(50);
 }
 await page.waitForFunction(()=>!document.querySelector('video'));
}
for(const stage of ['body','batches','success'])await run('subtitle lifecycle cancels obsolete translation: '+stage,'subtitle-lifecycle-'+stage,async(page,calls)=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1);
 const deadline=Date.now()+5000;
 if(stage==='body'){
  while(!calls.releaseSubtitle&&Date.now()<deadline)await page.waitForTimeout(20);
  assert.equal(typeof calls.releaseSubtitle,'function','subtitle body request is actually held');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('video'));
  calls.releaseSubtitle();await page.waitForTimeout(400);
  assert.equal(calls.translations||0,0,'late body must not start translation after exit');
 }else if(stage==='batches'){
  while((calls.releaseTranslations?.length||0)<4&&Date.now()<deadline)await page.waitForTimeout(20);
  assert.equal(calls.translations,4,'initial four workers reached the real translation API');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('video'));
  calls.translationReleased=true;calls.releaseTranslations.forEach(r=>r());await page.waitForTimeout(400);
  assert.equal(calls.translations,4,'exit must not schedule the remaining four batches');
  assert.equal(await page.evaluate(()=>localStorage.getItem('bili_subtr:2:en')),null,'cancelled track must not write a complete cache');
 }else{
  await page.waitForFunction(()=>document.querySelector('.subtitle-text')?.textContent.startsWith('EN:稳定字幕'));
  // The first cue can render while the other translation batches are in flight.
  await page.waitForFunction(()=>!!localStorage.getItem('bili_subtr:2:en'),null,{timeout:5000});
  assert.equal(calls.translations,8);
  const translated = await page.evaluate(()=>JSON.parse(localStorage.getItem('bili_subtr:2:en')).t);
  assert.equal(translated.length,800);
  assert.ok(translated.every((text,i)=>text==='EN:稳定字幕 '+i));
 }
});
function captureNativeSources() {
  window.__probe.nativeSources=[];
  const source=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'src');
  Object.defineProperty(HTMLMediaElement.prototype,'src',{configurable:true,get(){return this.__fixtureSrc||source.get.call(this)},set(value){this.__fixtureSrc=value;window.__probe.nativeSources.push({connected:this.isConnected,value})}});
}
async function nativeFixture(page) {
 await open(page);await page.waitForFunction(()=>window.__probe.mpds.length===1);
 await page.evaluate(captureNativeSources);
 await page.evaluate(()=>{
  window.__probe.rateCalls=[];window.__speedPending=[];window.__speedFailures=[];
  Object.defineProperty(HTMLMediaElement.prototype,'mediaId',{configurable:true,get(){return 'fixture-media'}});
  window.PalmServiceBridge=function(){};
  window.webOS={service:{request(uri,opts){
   let cancelled=false;const deliver=data=>{if(!cancelled)opts.onSuccess?.(data)};
   if(opts.method==='fetch'){
    const url=new URL(opts.parameters.url);
    if(url.searchParams.get('platform')==='html5'){window.__speedFailures.push(()=>deliver({returnValue:true,status:200,body:JSON.stringify({code:-1,message:'fixture html5 unavailable'})}));window.__speedPending.push(()=>deliver({returnValue:true,status:200,body:JSON.stringify({code:0,data:{durl:[{url:'https://media.bilivideo.com/native-'+window.__speedPending.length+'.mp4'}]}})}));}
    else fetch(url.href).then(r=>r.text()).then(body=>deliver({returnValue:true,status:200,body}));
   }else{if(opts.method==='setPlayRate')window.__probe.rateCalls.push(opts.parameters.playRate);queueMicrotask(()=>deliver({returnValue:true}));}
   return {cancel(){cancelled=true}};
  }}};
 });
 await page.keyboard.press('ArrowUp');
}
async function chooseSpeed(page,label) {
 await openSetting(page,'speed');
 await page.locator('.speed-popup .quality-option').filter({hasText:new RegExp('^'+label.replace('.','\\.')+'$')}).click();
 await page.locator('.player-more-panel:not(.ctrl-popup) [data-control="speed"].focused').waitFor();
}
for(const scenario of ['exit','normal','newer-speed','new-video','quality','exit-unloading','normal-unloading','success']) await run('native speed lifecycle: '+scenario,'native-speed-'+scenario,async page=>{
 await nativeFixture(page);
 if(scenario.endsWith('unloading'))await page.evaluate(()=>window.__holdUnload=true);
 await chooseSpeed(page,'2x');await page.waitForFunction(()=>window.__speedPending.length===1);
 if(scenario.endsWith('unloading')){await page.evaluate(()=>window.__speedPending[0]());await page.waitForFunction(()=>!!window.__releaseUnload);}
 if(scenario==='exit'||scenario==='exit-unloading'){
  await leavePlayer(page);
 }else if(scenario==='normal'||scenario==='normal-unloading')await chooseSpeed(page,'正常');
 else if(scenario==='newer-speed'){
  await chooseSpeed(page,'1.5x');await page.waitForFunction(()=>window.__speedPending.length===2);
  await page.evaluate(()=>window.__speedPending[1]());await page.waitForFunction(()=>window.__probe.rateCalls.length===1);
 }else if(scenario==='new-video'){
  await page.evaluate(()=>window.__openVideo({bvid:'BVnext',resumeMode:'none'}));
  await page.waitForFunction(()=>window.__probe.destroyed===1&&window.__probe.loads===2);
 }else if(scenario==='quality'){
  await openSetting(page,'quality');
  await page.locator('.quality-option').filter({hasText:'360P'}).click();
  await page.waitForFunction(()=>window.__probe.loads===2);
 }
 await page.evaluate(unloading=>unloading?window.__releaseUnload():window.__speedPending[0](),scenario.endsWith('unloading'));
 await page.waitForTimeout(300);
 const observed=await page.evaluate(()=>({sources:window.__probe.nativeSources,rates:window.__probe.rateCalls,loads:window.__probe.loads,unloads:window.__probe.unloads||0}));
 if(scenario==='success'){
  assert.equal(observed.sources.length,1);assert.equal(observed.sources[0].connected,true);assert.deepEqual(observed.rates,[2]);
  await chooseSpeed(page,'正常');await page.waitForFunction(()=>window.__probe.loads===2);
 }else if(scenario==='newer-speed'){
  assert.equal(observed.sources.length,1,'older URL must not replace newer native source');assert.deepEqual(observed.rates,[1.5]);
 }else{
  assert.equal(observed.sources.length,0,'cancelled native switch must not assign a media URL: '+JSON.stringify(observed));
  assert.deepEqual(observed.rates,[]);
  if(scenario==='normal-unloading')assert.equal(observed.loads,2,'returning to 1x during unload must restore DASH');
 }
});
for(const order of ['before-unload','after-unload','normal','quality','normal-before-metadata'])for(const paused of [false,true])await run('native speed unload recovery: '+order+' paused='+paused,'native-speed-unload-recovery-'+order,async page=>{
 await nativeFixture(page);
 await page.evaluate(paused=>{
  const v=document.querySelector('video');window.__holdUnload=true;
  window.__nativeClock={position:37,paused,plays:0};
  Object.defineProperty(v,'currentTime',{configurable:true,get:()=>window.__nativeClock.position,set:value=>window.__nativeClock.position=value});
  Object.defineProperty(v,'paused',{configurable:true,get:()=>window.__nativeClock.paused});
  v.play=()=>{window.__nativeClock.paused=false;window.__nativeClock.plays++;return Promise.resolve()};
 },paused);
 await chooseSpeed(page,'2x');await page.waitForFunction(()=>window.__speedPending.length===1);
 await page.evaluate(()=>window.__speedPending[0]());await page.waitForFunction(()=>!!window.__releaseUnload);
 if(order==='normal-before-metadata'){
  await page.evaluate(()=>{window.__holdUnload=false;window.__releaseUnload()});await page.waitForFunction(()=>window.__probe.rateCalls.length===1);
  await chooseSpeed(page,'正常');
 }else if(order==='normal'||order==='quality'){
  if(order==='normal')await chooseSpeed(page,'正常');
  else {await chooseSpeed(page,'正常');await openSetting(page,'quality');await page.locator('.quality-popup [data-control="16"]').click();}
  await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>window.__probe.loads),1,'replacement load waits for old unload');
  await page.evaluate(()=>{window.__holdUnload=false;window.__releaseUnload()});
 }else{
  await chooseSpeed(page,'1.5x');await page.waitForFunction(()=>window.__speedPending.length===2);
  if(order==='before-unload'){
   await page.evaluate(()=>window.__speedFailures[1]());await page.waitForTimeout(100);
   assert.equal(await page.evaluate(()=>window.__probe.loads),1,'failure recovery waits for old unload');
   await page.evaluate(()=>{window.__holdUnload=false;window.__releaseUnload()});
  }else{
   await page.evaluate(()=>{window.__holdUnload=false;window.__releaseUnload()});await page.waitForTimeout(100);
   await page.evaluate(()=>window.__speedFailures[1]());
  }
 }
 await page.waitForTimeout(400);
 const observed=await page.evaluate(()=>({loads:window.__probe.loads,positions:window.__probe.positions,loadDuringUnload:window.__probe.loadDuringUnload||false,sources:window.__probe.nativeSources,rates:window.__probe.rateCalls,clock:window.__nativeClock}));
 assert.equal(observed.loads,2,'latest intent must restore unloaded DASH: '+JSON.stringify(observed));
 assert.equal(observed.loadDuringUnload,false,'late unload cannot clear replacement DASH');
 assert.equal(observed.positions[1],37,'restore position captured before unload resets currentTime');
 assert.equal(observed.clock.paused,paused,'preserve user pause/play intent');
 if(order!=='normal-before-metadata'){assert.equal(observed.sources.length,0,'stale old native URL must stay discarded');assert.deepEqual(observed.rates,[]);}
 else {assert.equal(observed.sources.length,1);assert.deepEqual(observed.rates,[2]);}
});
await run('native speed unload recovery: newer native supersedes waiting 1x','native-speed-unload-newer-native',async page=>{
 await nativeFixture(page);await page.evaluate(()=>window.__holdUnload=true);
 await chooseSpeed(page,'2x');await page.waitForFunction(()=>window.__speedPending.length===1);
 await page.evaluate(()=>window.__speedPending[0]());await page.waitForFunction(()=>!!window.__releaseUnload);
 await chooseSpeed(page,'正常');await page.keyboard.press('Enter');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.waitForFunction(()=>window.__speedPending.length===2);
 await page.evaluate(()=>window.__speedPending[1]());await page.waitForTimeout(50);
 await page.evaluate(()=>{window.__holdUnload=false;window.__releaseUnload()});await page.waitForTimeout(400);
 const observed=await page.evaluate(()=>({loads:window.__probe.loads,unloads:window.__probe.unloads,sources:window.__probe.nativeSources,rates:window.__probe.rateCalls}));
 assert.equal(observed.loads,1,'obsolete waiting 1x must not reload DASH after newer native intent: '+JSON.stringify(observed));
 assert.equal(observed.unloads,1,'newer native intent reuses one pending unload');
 assert.equal(observed.sources.length,1);assert.deepEqual(observed.rates,[1.5]);
 await chooseSpeed(page,'正常');await page.waitForFunction(()=>window.__probe.loads===2);
});
// The C4 trace shows native readyState can remain 4 at load() entry, then
// reset to 0 before new metadata. Model that decoder boundary explicitly;
// passing startTime alone must not count as a successful paused restore.
for(const paused of [false,true])await run('native speed restores actual time after metadata paused='+paused,'native-speed-paused-boundary',async page=>{
 await nativeFixture(page);
 await page.evaluate(paused=>{
  const v=document.querySelector('video');window.__nativeClock={position:14.9,paused,plays:0};
  Object.defineProperty(v,'currentTime',{configurable:true,get:()=>window.__nativeClock.position,set:value=>window.__nativeClock.position=value});
  Object.defineProperty(v,'paused',{configurable:true,get:()=>window.__nativeClock.paused});
  v.play=()=>{window.__nativeClock.paused=false;window.__nativeClock.plays++;return Promise.resolve()};
 },paused);
 await chooseSpeed(page,'2x');await page.waitForFunction(()=>window.__speedPending.length===1);
 await page.evaluate(()=>window.__speedPending[0]());await page.waitForFunction(()=>window.__probe.rateCalls.length===1);
 await page.evaluate(()=>{const v=document.querySelector('video');Object.defineProperty(v,'readyState',{configurable:true,get:()=>4});v.dispatchEvent(new Event('loadedmetadata'));});
 assert.equal(await page.evaluate(()=>document.querySelector('video').currentTime),14.9,'native metadata applies original position');
 await chooseSpeed(page,'正常');await page.waitForFunction(()=>window.__probe.loads===2);await page.waitForTimeout(200);
 const observed=await page.evaluate(()=>({time:document.querySelector('video').currentTime,paused:document.querySelector('video').paused,ready:document.querySelector('video').readyState,positions:window.__probe.positions,unloads:window.__probe.unloads}));
 assert.equal(observed.time,14.9,'new DASH metadata must retain actual position, not just load startTime: '+JSON.stringify(observed));
 assert.equal(observed.paused,paused,'native round trip preserves pause/play');
 assert.equal(observed.ready,4);
});
for(const intent of ['exit','newer-native'])await run('native speed explicit detach honors '+intent,'native-speed-paused-boundary',async page=>{
 await nativeFixture(page);
 await page.evaluate(()=>{
  const v=document.querySelector('video');window.__nativeClock={position:14.9,paused:true,plays:0};
  Object.defineProperty(v,'currentTime',{configurable:true,get:()=>window.__nativeClock.position,set:value=>window.__nativeClock.position=value});
  Object.defineProperty(v,'paused',{configurable:true,get:()=>window.__nativeClock.paused});
  v.play=()=>{window.__nativeClock.paused=false;window.__nativeClock.plays++;return Promise.resolve()};
 });
 await chooseSpeed(page,'2x');await page.waitForFunction(()=>window.__speedPending.length===1);
 await page.evaluate(()=>window.__speedPending[0]());await page.waitForFunction(()=>window.__probe.rateCalls.length===1);
 await page.evaluate(()=>{const v=document.querySelector('video');Object.defineProperty(v,'readyState',{configurable:true,get:()=>4});v.dispatchEvent(new Event('loadedmetadata'));window.__holdUnload=true});
 await chooseSpeed(page,'正常');await page.waitForFunction(()=>window.__probe.unloads===2&&!!window.__releaseUnload);
 if(intent==='exit'){
  await leavePlayer(page);
 }else{
  await page.keyboard.press('Enter');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  await page.waitForFunction(()=>window.__speedPending.length===2);
  await page.evaluate(()=>window.__speedPending[1]());await page.waitForTimeout(50);
 }
 await page.evaluate(()=>{window.__holdUnload=false;window.__releaseUnload()});await page.waitForTimeout(200);
 const observed=await page.evaluate(()=>({loads:window.__probe.loads,unloads:window.__probe.unloads,sources:window.__probe.nativeSources,rates:window.__probe.rateCalls}));
 assert.equal(observed.loads,1,'obsolete DASH restore must not load after a newer intent: '+JSON.stringify(observed));
 assert.equal(observed.unloads,2,'newer intent shares the ongoing native detach');
 if(intent==='exit'){assert.equal(observed.sources.length,1);assert.deepEqual(observed.rates,[2]);}
 else{
  assert.equal(observed.sources.length,2);assert.deepEqual(observed.rates,[2,1.5]);
  await chooseSpeed(page,'正常');await page.waitForFunction(()=>window.__probe.loads===2);await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>document.querySelector('video').currentTime),14.9);
  assert.equal(await page.evaluate(()=>document.querySelector('video').paused),true);
 }
});
for (const mode of ['layout-legacy','layout-modern']) for(const ui of [1,1.4]) await run('player shelf separates progress, controls and recommendation tabs: '+mode+' scale='+ui,mode,async page=>{
 if(mode==='layout-legacy')await page.addStyleTag({content:'.player-controls,.panel-tab-row {gap:0!important}'});
 await open(page);await page.waitForFunction(()=>window.__probe.mpds.length===1);await page.waitForTimeout(200);
 await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowDown');
 await page.waitForFunction(()=>document.querySelectorAll('.related-card').length>=12);
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.player-controls')).opacity==='1');
 const layout=await page.evaluate(()=>{
  const box=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};
  return {progress:box('.player-progress-bar'),buttons:box('.player-btns'),tabs:box('.panel-tab-row'),title:box('.player-title'),firstButton:box('.player-btn'),grid:box('.related-grid')};
 });
 await page.screenshot({path:output+'/'+mode+'-'+ui+'.png'});
 assert.ok(layout.progress.height>=6,JSON.stringify(layout));
 assert.ok(layout.buttons.top>=layout.progress.bottom+8,JSON.stringify(layout));
 assert.ok(layout.tabs.top>=layout.buttons.bottom+8,JSON.stringify(layout));
 assert.ok(layout.buttons.height>=layout.firstButton.height,JSON.stringify(layout));
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');
 await page.waitForFunction(()=>{const b=document.querySelector('.player-btn.focused'),c=document.querySelector('.player-controls');if(!b)return false;const x=b.getBoundingClientRect(),y=c.getBoundingClientRect();return x.top>=y.top&&x.bottom<=y.bottom;});
}, {ui});
for (const mode of ['frame-ready','frame-cancel']) await run('auxiliary requests wait for real media data: '+mode,mode,async(page,calls)=>{
 await open(page);await page.waitForFunction(()=>!!window.__releaseFrame);await page.waitForTimeout(250);
 assert.equal(calls.meta,0);assert.equal(calls.extras,0);
 if(mode==='frame-cancel')await page.keyboard.press('Escape');
 await page.evaluate(()=>window.__releaseFrame());await page.waitForTimeout(350);
 if(mode==='frame-cancel'){assert.equal(calls.meta,0);assert.equal(calls.extras,0);}
 else {assert.equal(calls.meta,1);assert.ok(calls.extras>=3);}
});
await run('failed resume metadata is retried for subtitles after media data','startup-meta-error',async(page,calls)=>{
 await page.evaluate(()=>window.__openVideo({bvid:'BVtest',resumeMode:'auto'}));
 await page.waitForFunction(()=>window.__probe.loads===1);await page.waitForTimeout(750);
 assert.equal(calls.meta,2);assert.equal(calls.playurl,1);
 assert.equal(await page.evaluate(()=>window.__probe.positions[0]),undefined);
});
for (const mode of ['startup-overlap','startup-part']) await run('startup overlaps independent requests and preserves resume: '+mode,mode,async(page,calls)=>{
 await page.evaluate(()=>window.__openVideo({bvid:'BVtest',resumeMode:'auto'}));
 await page.waitForFunction(()=>window.__probe.loads===1);
 await page.waitForTimeout(650);
 const events=calls.events;
 const firstPu=events.find(x=>x.type==='playurl'),metaEnd=events.find(x=>x.type==='meta-end');
 assert.ok(firstPu.at<metaEnd.at,JSON.stringify(events));
 if(mode==='startup-overlap') {
   assert.ok(events.find(x=>x.type==='view').at<events.find(x=>x.type==='shaka').at,JSON.stringify(events));
   const trace=(await report(page)).startup;
   assert.ok(trace.stages.engine.ms>=600&&trace.stages.view.ms<600,JSON.stringify(trace));
   assert.ok(trace.stages.url.ms>=450&&trace.stages.resume.ms>=450,JSON.stringify(trace));
   assert.equal(calls.meta,1,'resume and subtitle metadata share the same response');
   assert.equal(calls.playurl,1);
 } else {
   assert.deepEqual(events.filter(x=>x.type==='playurl').map(x=>x.cid),['2','3'],'resume to another part must fetch that part');
   assert.equal(calls.meta,2,'chapters/subtitles belong to final part');
 }
 assert.equal(await page.evaluate(()=>window.__probe.positions[0]),12);
});
for (const mode of ['dolby-120', 'dolby-unknown']) await run('unverified Dolby frame rate keeps the original base layer: '+mode, mode, async page => {
 await open(page);await page.waitForFunction(()=>window.__probe.mpds.length===1);
 const mpd=await page.evaluate(()=>window.__probe.mpds[0]);
 assert.match(mpd,/codecs="hvc1.2.4.L156.90"/);
 assert.doesNotMatch(mpd,/codecs="dvh1/);
 assert.match(mpd,/<Representation id="126"/);
});
await run('Dolby inspection uses selected native signed backup without hostname substitution','dolby-signed-route',async(page,calls)=>{
 await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('bili_settings'));localStorage.setItem('bili_settings',JSON.stringify({...s,cdnRoute:'hwo1'}))});
 await open(page);await page.waitForFunction(()=>window.__probe.mpds.length===1);
 assert.equal(calls.dolbyProbeSigned,true);
 assert.match(await page.evaluate(()=>window.__probe.mpds[0]),/codecs="dvh1.08.09"/);
});
await run('comment rail renders one state and keeps controls unobscured','comments',async page=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1);
 await page.keyboard.press('ArrowUp');
 await page.locator('.player-btn').filter({hasText:'评论'}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.comment-card').length===3);
 const text=await page.locator('.comment-rail-body').innerText();
 assert.ok(!text.includes('comments.length'), 'JSX expression must not leak as visible text');
 assert.ok(!text.includes('暂无评论'), 'empty state must not accompany loaded comments');
 const layout=await page.evaluate(()=>{
   const controls=document.querySelector('.player-controls').getBoundingClientRect();
   const rail=document.querySelector('.comment-rail-body').getBoundingClientRect();
   return {controlsRight:controls.right,railLeft:rail.left,duplicate:!!document.querySelector('.player-comment-metadata')};
 });
 assert.ok(layout.controlsRight<=layout.railLeft,JSON.stringify(layout));
 assert.equal(layout.duplicate,false,'metadata must not overlap visible controls');
 await page.screenshot({path:`${output}/comment-rail.png`});
});
await run('buffer exhaustion is visible and retried without skipping video','stall',async page=>{
 await page.clock.install();
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1);
 await page.waitForTimeout(200);
 await page.evaluate(()=>{
   const v=document.querySelector('video');
   Object.defineProperty(v,'paused',{configurable:true,get:()=>false});
   Object.defineProperty(v,'readyState',{configurable:true,get:()=>1});
   v.dispatchEvent(new Event('waiting'));
 });
 await page.clock.runFor(5500);
 assert.equal(await page.locator('.player-buffering').count(),1);
 assert.ok(await page.evaluate(()=>window.__probe.retries)>0);
 assert.equal(await page.locator('video').evaluate(v=>v.currentTime),1);
 await page.evaluate(()=>{
   const v=document.querySelector('video');
   Object.defineProperty(v,'paused',{configurable:true,get:()=>true});
   v.dispatchEvent(new Event('pause'));
 });
 await page.clock.runFor(1500);
 assert.equal(await page.locator('.player-buffering').count(),0);
 const count=await page.evaluate(()=>window.__probe.retries);
 await page.clock.runFor(5000);
 assert.equal(await page.evaluate(()=>window.__probe.retries),count);
});
// Real React player, controlled decoder: no online event is emitted when a
// temporary DNS failure ends. Preserve both the current part and position.
for (const action of ['automatic', 'manual', 'exit', 'new-intent']) await run('outage recovery: '+action,'recovery',async(page,calls)=>{
 await page.clock.install();
 await page.evaluate(()=>window.__openVideo({bvid:'BVtest',cid:3,resumeMode:'at',progress:47}));
 await page.waitForFunction(()=>window.__probe.loads===1);await page.waitForTimeout(200);
 await page.evaluate(()=>{
  const v=document.querySelector('video');window.__paused=false;
  Object.defineProperty(v,'currentTime',{configurable:true,get:()=>47});
  Object.defineProperty(v,'paused',{configurable:true,get:()=>window.__paused});
  Object.defineProperty(v,'readyState',{configurable:true,get:()=>1});
  v.pause=function(){window.__paused=true;this.dispatchEvent(new Event('pause'));};
  v.dispatchEvent(new Event('waiting'));
 });
 await page.clock.runFor(2000);await page.clock.fastForward(31000);
 assert.equal(await page.getByText('播放暂时中断，请检查网络或切换线路',{exact:true}).isVisible(),true);
 if(action==='exit'){
  await page.keyboard.press('Escape');await page.clock.fastForward(25000);
  assert.equal(await page.locator('video').count(),0);assert.equal(await page.evaluate(()=>window.__probe.loads),1);return;
 }
 if(action==='manual')await page.keyboard.press('Enter');
 else await page.clock.fastForward(9000);
 await page.waitForFunction(()=>window.__probe.loads===2);
 assert.equal(await page.getByText('播放暂时中断，请检查网络或切换线路',{exact:true}).count(),0);
 assert.equal(await page.evaluate(()=>window.__probe.positions[1]),47);
 assert.equal(calls.events.filter(x=>x.type==='playurl').pop().cid,'3');
 assert.ok(await page.evaluate(()=>window.__probe.destroyed)>=1);
 assert.equal((await report(page)).stalls,1,'remount preserves the original stall');
 assert.equal((await report(page)).retries,1,'remount counted once');
 if(action==='new-intent'){
  await page.evaluate(()=>window.__openVideo({bvid:'BVtest',cid:3,resumeMode:'at',progress:73}));
  await page.waitForFunction(()=>window.__probe.loads===3);
  assert.equal(await page.evaluate(()=>window.__probe.positions[2]),73);
  assert.equal((await report(page)).stalls,0);assert.equal((await report(page)).retries,0);
 }
});
for (const kind of ['media', 'network']) await run('critical runtime error while paused: '+kind,'runtime-'+kind,async(page,calls)=>{
 await page.clock.install();
 await page.evaluate(()=>window.__openVideo({bvid:'BVtest',cid:3,resumeMode:'at',progress:47}));
 await page.waitForFunction(()=>window.__probe.loads===1);await page.waitForTimeout(200);
 await page.evaluate(kind=>{
  const v=document.querySelector('video');
  Object.defineProperty(v,'currentTime',{configurable:true,get:()=>47});
  Object.defineProperty(v,'paused',{configurable:true,get:()=>true});
  for(let i=0;i<2;i++)window.__shakaPlayer.events.error({detail:{category:kind==='media'?3:1,code:kind==='media'?3016:1001,severity:2,data:['https://media.bilivideo.com/video?upsig=private-signature']}});
 },kind);
 await page.getByText('重试播放',{exact:true}).waitFor();
 assert.equal(await page.locator('.player-page .loading').count(),0);
 const errors=await page.evaluate(async()=>{return (await import('/src/utils/errlog.js')).getErrors().filter(e=>e.tag==='playback-error')});
 assert.equal(errors.length,1,'duplicate notification only records one failure');
 assert.match(errors[0].d,new RegExp('code='+(kind==='media'?3016:1001)));
 assert.doesNotMatch(JSON.stringify(errors),/upsig|private-signature/);
 await page.screenshot({path:output+'/runtime-'+kind+'.png'});
 await page.clock.fastForward(8100);
 if(kind==='media'){
  // Deliberately hold the replacement load before reading its Blob MPD. The
  // load-call counter alone must never be used as proof of completed recovery.
  await page.waitForFunction(()=>typeof window.__releasePausedRecovery==='function');
  assert.equal(await page.evaluate(()=>window.__probe.positions.length),1,'second load is still pending');
  await page.evaluate(()=>window.__releasePausedRecovery());
 }
 await page.waitForFunction(()=>window.__probe.loads===2&&window.__probe.positions.length===2&&!document.querySelector('.player-page .loading'));
 assert.equal(await page.evaluate(()=>window.__probe.positions[1]),47);
 assert.equal(calls.events.filter(x=>x.type==='playurl').pop().cid,'3');
 assert.equal(await page.getByText('重试播放',{exact:true}).count(),0);
});
await run('recoverable runtime network error keeps player and retries streaming','runtime-warning',async page=>{
 await page.clock.install();await open(page);await page.waitForFunction(()=>window.__probe.loads===1);await page.waitForTimeout(200);
 await page.evaluate(()=>window.__shakaPlayer.events.error({detail:{category:1,code:1001,severity:1}}));
 await page.clock.fastForward(25000);
 assert.equal(await page.evaluate(()=>window.__probe.loads),1);
 assert.equal(await page.evaluate(()=>window.__probe.retries),1);
 assert.equal(await page.getByText('重试播放',{exact:true}).count(),0);
});
await run('leaving after fatal runtime error cancels delayed recovery','runtime-exit',async page=>{
 await page.clock.install();await open(page);await page.waitForFunction(()=>window.__probe.loads===1);await page.waitForTimeout(200);
 await page.evaluate(()=>{window.__lateError=window.__shakaPlayer.events.error;window.__lateError({detail:{category:3,code:3016,severity:2}})});
 await page.getByText('重试播放',{exact:true}).waitFor();await page.keyboard.press('Escape');
 await page.evaluate(()=>window.__lateError({detail:{category:3,code:3016,severity:2}}));
 await page.clock.fastForward(25000);
 assert.equal(await page.locator('video').count(),0);assert.equal(await page.evaluate(()=>window.__probe.loads),1);
});
await run('repeated fatal runtime errors exhaust bounded remount budget','runtime-budget',async page=>{
 await page.clock.install();await open(page);
 for(let i=0;i<3;i++) {
  await page.waitForFunction(n=>window.__probe.loads===n,i+1);await page.waitForTimeout(200);
  await page.evaluate(()=>window.__shakaPlayer.events.error({detail:{category:3,code:3016,severity:2}}));
  await page.getByText('重试播放',{exact:true}).waitFor();
  if(i<2)await page.clock.fastForward((i+1)*8000+100);
 }
 await page.getByText('自动重试已停止，按 OK 重试或返回退出',{exact:true}).waitFor();
 await page.clock.fastForward(120000);assert.equal(await page.evaluate(()=>window.__probe.loads),3);
 await page.keyboard.press('Enter');await page.waitForFunction(()=>window.__probe.loads===4);
});
await run('creator follow from player settings menu','follow',async(page,calls)=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1);await page.waitForTimeout(200);
 assert.equal(calls.follow||0,0);
 const relationReady=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/x/relation'));
 await page.keyboard.press('ArrowUp');
 await (await relationReady).finished();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 for(let i=0;i<9 && !await page.locator('.player-btns [data-control="settings"].focused').count();i++)await page.keyboard.press('ArrowRight');
 assert.equal(await page.locator('.player-btns [data-control="settings"].focused').count(),1,'Settings is reachable from the primary row');
 await page.keyboard.press('Enter');await page.locator('.player-more-panel').waitFor();
 for(let i=0;i<6 && !await page.locator('.player-more-panel [data-control="follow"].focused').count();i++)await page.keyboard.press('ArrowDown');
 assert.equal(await page.locator('.player-more-panel [data-control="follow"].focused').count(),1,'Follow is reachable in the playback settings menu');
 await page.keyboard.press('Enter');
 await page.locator('.player-more-panel').getByText('取消关注 UP 主',{exact:true}).waitFor();
 assert.equal(calls.follow,1);
 await page.keyboard.press('Escape');await page.locator('.player-more-panel').waitFor({state:'detached'});
 assert.equal(await page.locator('.player-btns [data-control="settings"].focused').count(),1,'Back returns to Settings in the primary row');
});
for(const target of ['danmaku','danmakuSettings','follow'])await run('settings focus survives delayed subtitle insertion: '+target,'follow-settings-delayed-'+target,async(page,calls)=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1&&!document.querySelector('.player-page .loading'));
 const deadline=Date.now()+5000;
 while(!calls.releaseSettingsMetadata&&Date.now()<deadline)await page.waitForTimeout(20);
 assert.equal(typeof calls.releaseSettingsMetadata,'function','subtitle metadata is held while playback runs');
 const relationReady=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/x/relation'));
 await page.keyboard.press('ArrowUp');await (await relationReady).finished();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 for(let i=0;i<9&&!await page.locator('.player-btns [data-control="settings"].focused').count();i++)await page.keyboard.press('ArrowRight');
 assert.equal(await page.locator('.player-btns [data-control="settings"].focused').count(),1);
 await page.keyboard.press('Enter');await page.locator('.player-more-panel').waitFor();
 assert.equal(await page.locator('.player-more-panel [data-control="subtitle"]').count(),0);
 const focused=page.locator('.player-more-panel:not(.ctrl-popup) [data-control="'+target+'"].focused');
 for(let i=0;i<6&&!await focused.count();i++)await page.keyboard.press('ArrowDown');
 assert.equal(await focused.count(),1,'target is focused before the new row arrives');
 calls.releaseSettingsMetadata();
 await page.locator('.player-more-panel [data-control="subtitle"]').waitFor();
 assert.equal(await focused.count(),1,'inserting Subtitle keeps focus on the same setting ID');
 assert.equal(calls.follow||0,0,'inserting a setting never performs a follow write');
 await page.keyboard.press('Enter');
 if(target==='danmaku'){
  await page.waitForFunction(()=>document.querySelector('.player-more-panel [data-control="danmaku"]')?.getAttribute('aria-pressed')==='false');
  assert.equal(await page.locator('.subtitle-popup').count(),0,'OK toggles danmaku instead of opening the inserted subtitle row');
 }else if(target==='danmakuSettings'){
  await page.locator('.dm-settings').waitFor();await page.keyboard.press('Escape');
  await page.locator('.dm-settings').waitFor({state:'detached'});
 }else{
  await page.locator('.player-more-panel').getByText('取消关注 UP 主',{exact:true}).waitFor();
  assert.equal(calls.follow,1,'OK writes the intended creator follow action exactly once');
 }
 assert.equal(await focused.count(),1,'the action or nested Back restores the same setting');
 await page.keyboard.press('Escape');await page.locator('.player-more-panel').waitFor({state:'detached'});
 assert.equal(await page.locator('.player-btns [data-control="settings"].focused').count(),1);
 await page.keyboard.press('Enter');await focused.waitFor();
 assert.equal(await page.evaluate(()=>window.__probe.loads),1,'changing setting focus does not reload media');
});
await run('outage recovery: permanent outage has a finite retry budget','network',async(page,calls)=>{
 await page.clock.install();await open(page);
 await page.getByText('重试播放',{exact:true}).waitFor();
 for (const delay of [8100,16100]) {
  await page.clock.fastForward(delay);await page.getByText('重试播放',{exact:true}).waitFor();
 }
 await page.getByText('自动重试已停止，按 OK 重试或返回退出',{exact:true}).waitFor();
 const count=await page.evaluate(()=>window.__probe.loads);
 await page.clock.fastForward(120000);
 assert.equal(await page.evaluate(()=>window.__probe.loads),count);
 assert.equal(count,6,'two initial attempts and two bounded recovery rounds');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>!document.querySelector('video'));
});
for (const mode of ['premium', 'premium-fallback', 'dolby', 'dolby-fallback']) {
 await run('actual manifest and codec fallback: '+mode,mode,async page=>{
  await open(page);
  const count=mode==='premium-fallback'?3:mode==='dolby-fallback'?2:1;
  await page.waitForFunction(n=>window.__probe.loads===n,count);
  await page.waitForTimeout(300);
  const mpds=await page.evaluate(()=>window.__probe.mpds);
  assert.equal(mpds.length,count);
  assert.ok(!mpds.at(-1).includes('av01'), 'unsupported higher bitrate AV1 must not win');
  if(mode==='premium') assert.match(mpds[0],/codecs="ec-3"/);
  if(mode==='premium-fallback') {
    assert.match(mpds[0],/codecs="ec-3"/);assert.match(mpds[1],/codecs="fLaC"/);assert.match(mpds[2],/codecs="mp4a.40.2"/);
  }
  if(mode.startsWith('dolby')) {
    assert.match(mpds[0],/codecs="dvh1.08.09"/);
    if(mode==='dolby-fallback') assert.match(mpds[1],/codecs="hvc1.2.4.L156.90"/);
  }
  assert.equal(await page.locator('.player-page .loading').count(),0);
 });
}

await run('cancelled load stops retries and releases the player','cancel',async(page,calls)=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1);
 await page.keyboard.press('Escape');await page.waitForTimeout(1600);
 assert.equal(await page.locator('.player-page').count(),0);
 assert.equal(calls.playurl,1);assert.equal(await page.evaluate(()=>window.__probe.loads),1);
 assert.equal((await report(page)).startup.state,'cancelled');
});
await run('leaving while video information is pending prevents later streaming','slow-info',async(page,calls)=>{
 await open(page);await page.waitForTimeout(400);await page.keyboard.press('Escape');await page.waitForTimeout(1500);
 assert.equal(calls.playurl,0);assert.equal(await page.evaluate(()=>window.__probe.loads),0);
});
await run('failed quality load restores original stream with explicit DASH MIME','quality-restore',async page=>{
 await open(page);await page.waitForFunction(()=>window.__probe.mpds.length===1);
 await page.keyboard.press('ArrowUp');
 await openSetting(page,'quality');
 await page.locator('.quality-option').filter({hasText:'360P'}).click();
 await page.waitForFunction(()=>window.__probe.loads===3);
 await page.waitForFunction(()=>!document.querySelector('.player-page .loading'));
 assert.deepEqual(await page.evaluate(()=>window.__probe.mimes),Array(3).fill('application/dash+xml'));
 const switchReport=(await report(page)).qualitySwitch;assert.equal(switchReport.state,'failed');assert.equal(switchReport.stage,'load');assert.equal(switchReport.category,1);
 assert.equal(await page.locator('.player-page .player-error').count(),0);
});
await run('quality voucher explains API refusal and preserves the playing stream','quality-voucher',async page=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1);
 await page.keyboard.press('ArrowUp');await openSetting(page,'quality');
 await page.locator('.quality-option').filter({hasText:'360P'}).click();
 await page.waitForFunction(()=>document.body.innerText.includes('风控校验未通过'));
 assert.equal(await page.evaluate(()=>window.__probe.loads),1);
 const r=(await report(page)).qualitySwitch;
 assert.equal(r.state,'failed');assert.equal(r.stage,'url');assert.equal(r.reason,'verification_required');assert.equal(r.hasStream,false);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bili_settings')).quality),80);
});
await run('missing requested quality keeps existing stream and never blames membership','quality-missing',async page=>{
 await page.evaluate(()=>window.__openVideo({bvid:'BVtest',resumeMode:'none'}));
 await page.waitForFunction(()=>window.__probe.loads===1);
 await page.keyboard.press('ArrowUp');
 await openSetting(page,'quality');
 await page.locator('.quality-option').filter({hasText:'360P'}).click();
 await page.waitForFunction(()=>document.body.innerText.includes('画质切换失败'));
 assert.equal(await page.evaluate(()=>window.__probe.loads),1);
 assert.ok(!(await page.locator('body').innerText()).includes('该画质需要大会员'));
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bili_settings')).quality),80);
});
await run('4K TV starts 8K source at available HDR tier without loading stuck 8K','resolution-8k',async(page,calls)=>{
 await page.evaluate(()=>{window.PalmSystem={deviceInfo:JSON.stringify({screenWidth:3840,screenHeight:2160})}});
 await open(page);await page.waitForFunction(()=>window.__probe.mpds.length===1);
 const p=await page.evaluate(()=>window.__probe);assert.match(p.mpds[0],/Representation id="125"/);
 assert.doesNotMatch(p.mpds[0],/width="7680"/);assert.equal(calls.playurl,1);
});
await run('same-quality HEVC decoder failure tries AVC without dropping to 1080p','codec-fallback',async(page,calls)=>{
 await page.evaluate(()=>window.__openVideo({bvid:'BVtest',resumeMode:'none'}));
 await page.waitForFunction(()=>window.__probe.mpds.length===2);
 const p=await page.evaluate(()=>window.__probe);
 assert.match(p.mpds[0],/codecs="hvc1/);assert.match(p.mpds[1],/codecs="avc1/);
 assert.ok(p.mpds.every(m=>m.includes('Representation id="120"')));
 assert.ok(p.configs.some(c=>c.ignoreHardwareResolution===true));assert.equal(calls.playurl,1);
});
await run('network failure stops after two outer attempts instead of trying every quality','network',async(page,calls)=>{
 await open(page);await page.waitForTimeout(2000);assert.equal(calls.playurl,2);
 const trace=(await report(page)).startup;assert.equal(trace.state,'failed');assert.equal(trace.stages.load.errors,2);assert.equal(trace.stages.url.count,2);assert.equal(trace.points.data,undefined);
 assert.equal(await page.locator('.player-page .loading').count(),0);
});
await run('transient network failure can recover on the second attempt','retry',async(page,calls)=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===2);
 await page.waitForTimeout(300);assert.equal(calls.playurl,2);assert.equal(await page.locator('.player-page .loading').count(),0);
});
for (const mode of ['unchanged','renewed']) {
 await run('denied media retries at original quality with '+mode+' signed URL','denied-segment-'+mode,async(page,calls)=>{
  await open(page);
  await page.waitForFunction(()=>window.__probe.chosen?.length===2 && document.querySelector('video')?.readyState>=2);
  const [first,second]=await page.evaluate(()=>window.__probe.chosen);
  assert.match(first[1],/media\.bilivideo\.com\/primary-audio\?sign=old$/);
  assert.equal(second[0],first[0],'unaffected video on the same host keeps its route');
  assert.ok(second[1].endsWith(mode==='unchanged'?'/backup.bilivideo.com/audio?sign=backup%2Fonly&part=1':'/media.bilivideo.com/primary-audio?sign=new'));
  assert.equal(calls.playurl,2);assert.deepEqual(calls.requestedQualities,[80,80]);
 });
}
await run('denied media rotates to backup host when renewed URL stays denied on the same host','denied-segment-host-persistent',async(page,calls)=>{
 await open(page);
 await page.waitForFunction(()=>window.__probe.chosen?.length===3 && document.querySelector('video')?.readyState>=2);
 const [first,second,third]=await page.evaluate(()=>window.__probe.chosen);
 assert.match(first[1],/media\.bilivideo\.com\/primary-audio\?sign=old$/);
 assert.match(second[1],/media\.bilivideo\.com\/primary-audio\?sign=new$/);
 assert.ok(third[1].endsWith('/backup.bilivideo.com/audio?sign=backup%2Fonly&part=1'));
 assert.equal(calls.playurl,2);assert.deepEqual(calls.requestedQualities,[80,80]);
});
// The decoder sees the first URL after the production request filter. Record
// each attempt, including rollback, so a successful first frame isn't enough.
for (const [scenario, paused] of [['reuse', false], ['fresh', true], ['rollback', false], ['rollback', true], ['unavailable', true], ['exit', false]]) {
  await run('quality CDN recovery: ' + scenario + ' paused=' + paused, 'denied-segment-switch-' + scenario, async (page, calls) => {
    await open(page);
    await page.waitForFunction(() => window.__probe.chosen && document.querySelector('video')?.readyState >= 2 && !document.querySelector('.player-page .loading'));
    const start = await page.evaluate(paused => {
      const video = document.querySelector('video');
      Object.defineProperty(video, 'paused', { configurable: true, get: () => paused });
      Object.defineProperty(video, 'currentTime', { configurable: true, get: () => 37 });
      window.__probe.plays = 0;
      video.play = () => { window.__probe.plays++; return Promise.resolve(); };
      return window.__probe.loads;
    }, paused);
    await page.keyboard.press('ArrowUp');
    await openSetting(page, 'quality');
    await page.locator('.quality-option').filter({ hasText: '360P' }).click();
    if (scenario === 'exit') {
      await page.waitForFunction(() => !!window.__releaseSwitch);
      await leavePlayer(page);
      await page.evaluate(() => window.__releaseSwitch());
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => window.__probe.loads), start + 1);
      return;
    }
    await page.waitForFunction(n => window.__probe.loads > n && !document.querySelector('.player-page .loading'), start);
    const { chosen, positions, plays } = await page.evaluate(() => window.__probe);
    const trace = (await report(page)).qualitySwitch;
    const audio = chosen.map(pair => pair[1].includes('/primary-audio') ? 'primary' : 'backup');
    assert.ok(positions.slice(start).every(p => p === 37), 'same position on every load');
    assert.equal(calls.playurl, start + 1, 'no redundant playurl during retry or restore');
    assert.equal(await page.locator('.player-error').count(), Number(scenario === 'unavailable'), audio.join(' -> '));
    assert.equal(plays, paused ? 0 : 1, 'resume only after the last successful load');
    if (scenario === 'reuse') {
      assert.deepEqual(audio, ['primary', 'backup', 'backup']);
      assert.equal(trace.served, 16);
    } else if (scenario === 'fresh') {
      assert.deepEqual(audio, ['primary', 'primary', 'backup']);
      assert.equal(trace.served, 16);
    } else {
      assert.equal(trace.state, 'failed');
      assert.equal(trace.http, 403);
      assert.equal(trace.request, 'media');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.bili_settings).quality), 80);
      assert.equal(await page.getByText('画质切换失败，已保留原画质', { exact: true }).count(), Number(scenario === 'rollback'));
      assert.ok(chosen.length <= start + 4, 'at most two audio URLs for each stream');
      if (scenario === 'rollback') assert.equal(audio.at(-1), 'backup');
    }
  });
}

await run('denied cached auto mirror demotes immediately without extra playurl','denied-segment-auto-mirror',async(page,calls)=>{
 await open(page);
 await page.waitForFunction(()=>window.__probe.chosen?.length===2 && document.querySelector('video')?.readyState>=2);
 const [first,second]=await page.evaluate(()=>window.__probe.chosen);
 assert.match(first[1],/upos-sz-mirrorcosov\.bilivideo\.com\/upgcxcode\/audio\.m4s\?sign=native$/);
 assert.match(second[1],/upos-sz-mirrorali\.bilivideo\.com\/upgcxcode\/audio\.m4s\?sign=native$/);
 const health=await page.evaluate(()=>JSON.parse(localStorage.bili_cdn_health_v1).entries['upos-sz-mirrorcosov.bilivideo.com']);
 assert.equal(health.ok,false);
 assert.equal(calls.playurl,1);
});
await run('danmaku segment binary transport decodes Luna base64 response','fonts',async(page)=>{
 const result=await page.evaluate(async()=>{
  const {getDanmakuSegment}=await import('/src/api/client.js');
  const bytes=[10,9,16,232,7,24,1,58,2,111,107];
  let requested;
  window.PalmServiceBridge=function(){};
  window.webOS={service:{request:(uri,options)=>{requested=options.parameters.url;setTimeout(()=>options.onSuccess({returnValue:true,status:200,bodyBase64:btoa(String.fromCharCode(...bytes))}),0);return {cancel(){}};}}};
  const luna=await getDanmakuSegment(2,2);
  delete window.webOS;delete window.PalmServiceBridge;
  return {luna,requested};
 });
 assert.equal(result.luna[0].time,1);assert.equal(result.luna[0].text,'ok');
 assert.match(result.requested,/segment_index=2/);
});

for(const [name,dm,sub] of [['small',.8,.85],['normal',1,1],['large',1.3,1.2],['largest',1.6,1.4]]){
 await run('actual danmaku and subtitle font sizes: '+name,'fonts',async(page)=>{
  await open(page);await page.locator('.danmaku-item').first().waitFor();await page.locator('.subtitle-text').waitFor();
  assert.equal(await page.locator('.danmaku-item').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize)),Math.round(28*dm));
  assert.equal(await page.locator('.subtitle-text').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)),Math.round(34*sub));
 },{dm,sub});
}

await run('startup report separates slow media readiness and stays visible when diagnostics APIs fail','trace-media',async(page,calls)=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1);
 await page.waitForTimeout(1500);
 const r=await report(page),trace=r.startup;
 assert.equal(trace.state,'ready');
 assert.equal(trace.requests,1);assert.equal(trace.responses,1);assert.equal(trace.retries,1);
 assert.ok(trace.points.response-trace.points.request>=350,JSON.stringify(trace));
 assert.ok(trace.points.data-trace.points.metadata>=600,JSON.stringify(trace));
 assert.ok(trace.points.playing>=trace.points.data,JSON.stringify(trace));
 assert.ok(Math.abs(r.startupMs-trace.points.data)<=5);
 assert.equal(trace.stages.load.count,1);assert.equal(trace.stages.load.pending,0);
 assert.ok(trace.stages.load.start<=trace.points.request);
 assert.ok(trace.points.vappend>=trace.points.metadata&&trace.points.vappend<trace.points.data);
 assert.equal(trace.hosts.request,'media.bilivideo.com');assert.equal(trace.hosts.video,'media.bilivideo.com');
 assert.equal(trace.retryKinds[0].kind,'media');assert.equal(trace.retryKinds[0].code,1001);
 await page.keyboard.press('Escape');calls.fail=true;
 await page.locator('[data-focus-id="sidebar-13-0"]').click();
 await page.locator('[data-focus-id="content-9-0"]').click();
 const summary=page.locator('.startup-summary');await summary.scrollIntoViewIfNeeded();
 assert.match(await summary.innerText(),/最近一次起播.*[0-9]+\.[0-9]+s/);
 assert.match(await summary.innerText(),/首个媒体响应.*媒体就绪.*播放事件/);
 await page.locator('.diagnostic-preview').waitFor();
 await page.locator('.diagnostic-export').click();
 await page.waitForFunction(()=>!!document.querySelector('.diagnostic-report svg'));
 assert.match(await page.locator('.diagnostic-panel').innerText(),/❌/);
 await page.locator('.diagnostic-panel').screenshot({path:output+'/diagnostics-api-failure.png'});
});
await run('diagnostics without a previous video explains how to obtain startup evidence','trace-empty',async(page,calls)=>{
 calls.fail=true;
 await page.locator('[data-focus-id="sidebar-13-0"]').click();
 await page.locator('[data-focus-id="content-9-0"]').click();
 assert.match(await page.locator('.startup-summary').innerText(),/先播放一个视频/);
});
await run('Luna requests time out, cancel their bridge and ignore late success','fonts',async page=>{
 await page.clock.install();
 await page.evaluate(async()=>{
  const { rawFetch }=await import('/src/api/client.js');
  window.PalmServiceBridge=function(){};
  window.__luna={cancels:0,result:null};
  window.webOS={service:{request:(uri,opts)=>{window.__late=opts.onSuccess;return {cancel(){window.__luna.cancels++}}}}};
  rawFetch('https://api.bilibili.com/test',{}).then(()=>window.__luna.result='success',e=>window.__luna.result=e.message);
 });
 await page.clock.fastForward(21000);
 assert.match(await page.evaluate(()=>window.__luna.result)||'',/timeout/i);
 assert.equal(await page.evaluate(()=>window.__luna.cancels),1);
 await page.evaluate(()=>window.__late({returnValue:true,newCookies:{shouldNeverBeSaved:true}}));
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bili_auth')||'{}').shouldNeverBeSaved),undefined);
});
await run('member identity displays active annual badge','member-identity',async page=>{
 await page.waitForFunction(()=>document.querySelector('.membership-badge')?.textContent==='年度大会员');
 await page.locator('.sidebar-item').filter({hasText:'我的'}).click();
 await page.waitForFunction(()=>document.querySelectorAll('.membership-badge').length===2);
 await page.waitForTimeout(250); // let drawer opacity transition finish before visual evidence
 await page.screenshot({path:output+'/member-identity.png'});
});
await run('member default requests highest and supports explicit manual and automatic choices','member-auto',async(page,calls)=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1&&!document.querySelector('.loading'));
 assert.equal(calls.requestedQualities[0],127);
 assert.match(await page.evaluate(()=>window.__lastMpd),/id="120"/);
 await page.keyboard.press('ArrowUp');await openSetting(page,'quality');
 assert.equal(await page.locator('.quality-option.active').textContent(),'自动 · 最高可用');
 await page.locator('.quality-option').filter({hasText:'1080P'}).click();
 await page.waitForFunction(()=>window.__appStorage.getSettings().quality===80&&window.__appStorage.getSettings().qualityMode==='manual');
 await openSetting(page,'quality');
 await page.locator('.quality-option').filter({hasText:'自动 · 最高可用'}).click();
 await page.waitForFunction(()=>window.__appStorage.getSettings().quality==='auto');
 assert.deepEqual(calls.requestedQualities,[127,80,127]);
 assert.match(await page.evaluate(()=>window.__lastMpd),/id="120"/);
});
await run('member full quality ladder scrolls with remote at large UI size','member-tall',async page=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1&&!document.querySelector('.loading'));
 await page.keyboard.press('ArrowUp');await openSetting(page,'quality');
 for(let i=0;i<12;i++)await page.keyboard.press('ArrowDown');
 const bounds=await page.locator('.quality-popup .focused').evaluate(el=>{const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect();return {top:r.top,bottom:r.bottom,parentTop:p.top,parentBottom:p.bottom,text:el.textContent}});
 assert.match(bounds.text,/360P/);assert.ok(bounds.top>=bounds.parentTop&&bounds.bottom<=bounds.parentBottom+1&&bounds.parentTop>=0,JSON.stringify(bounds));
 await page.screenshot({path:output+'/member-quality-menu.png'});
},{ui:1.25});
await run('Back dismissal ignores pointer jitter until deliberate wheel or D-pad input','pointer-dismiss',async page=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1);
 await page.keyboard.press('ArrowUp');
 await page.keyboard.press('Escape');
 const visible=()=>page.evaluate(()=>getComputedStyle(document.querySelector('.player-controls')).opacity);
 await page.waitForTimeout(500);assert.equal(await visible(),'0');
 for(let i=0;i<3;i++){await page.mouse.move(500+i*20,400+i*10);await page.waitForTimeout(450);assert.equal(await visible(),'0');}
 await page.mouse.wheel(0,120);await page.waitForTimeout(500);assert.equal(await visible(),'1');
 await page.keyboard.press('Escape');await page.waitForTimeout(500);assert.equal(await visible(),'0');
 await page.mouse.move(620,420);await page.waitForTimeout(500);assert.equal(await visible(),'0');
 await page.keyboard.press('ArrowDown');await page.waitForTimeout(500);assert.equal(await visible(),'1');
 // Auto-hide is distinct from explicit Back: pointer remains usable afterward.
 await page.waitForTimeout(5500);await page.mouse.move(650,430);await page.waitForTimeout(500);assert.equal(await visible(),'1');
});
await run('remote media keys support play pause toggle and ignore held repeats','media-keys',async page=>{
 await open(page);await page.waitForFunction(()=>window.__probe.mpds.length===1 && !document.querySelector('.player-page .loading'));
 // Wait for startup's initial play before counting explicit remote commands.
 await page.evaluate(()=>{
   window.__mediaKeys={paused:false,plays:0,pauses:0};const media=document.querySelector('video');
   Object.defineProperty(media,'paused',{configurable:true,get:()=>window.__mediaKeys.paused});
   media.play=()=>{window.__mediaKeys.plays++;window.__mediaKeys.paused=false;media.dispatchEvent(new Event('play'));return Promise.resolve()};
   media.pause=()=>{window.__mediaKeys.pauses++;window.__mediaKeys.paused=true;media.dispatchEvent(new Event('pause'))};
 });
 const key=(key,keyCode,repeat=false)=>page.evaluate(({key,keyCode,repeat})=>window.dispatchEvent(new KeyboardEvent('keydown',{key,keyCode,repeat,bubbles:true,cancelable:true})),{key,keyCode,repeat});
 await key('Unidentified',19);assert.equal(await page.evaluate(()=>document.querySelector('video').paused),true);
 await key('Unidentified',415);await key('Unidentified',415);assert.equal(await page.evaluate(()=>window.__mediaKeys.plays),1,'dedicated Play is idempotent after startup');
 await key('MediaPlayPause',0);await key('MediaPlayPause',0,true);assert.equal(await page.evaluate(()=>document.querySelector('video').paused),true);
 await key('Unidentified',179);assert.equal(await page.evaluate(()=>document.querySelector('video').paused),false);
 await page.evaluate(()=>Object.defineProperty(document.querySelector('video'),'readyState',{configurable:true,get:()=>1}));
 await key('MediaPause',0);assert.equal(await page.evaluate(()=>document.querySelector('video').paused),true);await key('MediaPlay',0);assert.equal(await page.evaluate(()=>document.querySelector('video').paused),false);
 // Media buttons must not open navigation panels or change quality.
 assert.equal(await page.locator('.quality-panel').count(),0);
 assert.equal(await page.evaluate(()=>window.__probe.loads),1);
});

async function pgcFixture(page, episodes, progress) {
  const seasons = [], streams = [];
  await page.route('**/pgc/view/web/season?**', route => {
    const params = new URL(route.request().url()).searchParams;
    const id = params.get('ep_id') || params.get('season_id');
    seasons.push(id);
    return route.fulfill({ json: id ? { code: 0, result: {
      season_id: 111, season_title: '本地测试剧集', episodes, user_status: progress && { progress },
    } } : { code: -400 } });
  });
  page.on('request', request => {
    const { pathname, searchParams } = new URL(request.url());
    if (pathname.endsWith('/pgc/player/web/v2/playurl')) {
      streams.push([searchParams.get('ep_id'), searchParams.get('cid'), searchParams.get('qn')]);
    }
  });
  return { seasons, streams };
}

async function openFollowedSeries(page, { progress, fallback }) {
  const episodes = [222, 223, 224].map((id, i) => ({ id, cid: 333 + i, title: String(i + 1), duration: 100000 }));
  const { seasons, streams } = await pgcFixture(page, episodes, progress);
  const statuses = [];
  await page.route('**/pgc/view/web/season/user/status?**', route => {
    statuses.push(new URL(route.request().url()).searchParams.get('season_id'));
    return route.fulfill({ json: { code: 0, result: { progress: fallback } } });
  });
  await page.route('**/space/bangumi/follow/list?**', route => route.fulfill({ json: { code: 0, data: {
    total: 1, list: [{ season_id: 111, title: '本地测试剧集', new_ep: { id: 224, index_show: '更新至第3话' } }],
  } } }));
  await page.locator('.sidebar-item').filter({ hasText: '我的' }).click();
  await page.locator('.library-page .fav-chip').filter({ hasText: '追番' }).click();
  const card = page.locator('.library-page .video-card').filter({ hasText: '本地测试剧集' });
  await card.click();
  await page.waitForFunction(() => window.__probe.positions.length || document.querySelector('.player-error'));
  assert.equal(await page.locator('.player-error').count(), 0);
  assert.deepEqual(seasons, ['111']);
  assert.deepEqual(statuses, fallback ? ['111'] : [], 'only request viewer status when missing from the season');
  return { card, streams };
}

for (const [name, viewer, episode, cid, position] of [
  ['resume via viewer status', { fallback: { last_ep_id: 223, last_time: 37 } }, '223', '334', 37],
  ['advance after completion', { progress: { last_ep_id: 222, last_time: -1 } }, '223', '334', undefined],
  ['ignore expired progress', { progress: { last_ep_id: 999, last_time: 42 } }, '222', '333', undefined],
]) {
  await run('PGC followed series: ' + name, 'follow-pgc', async page => {
    const { streams } = await openFollowedSeries(page, viewer);
    assert.deepEqual(streams, [[episode, cid, '80']]);
    assert.deepEqual(await page.evaluate(() => window.__probe.positions), [position], 'Shaka receives seconds for the selected episode only');
  });
}

await run('PGC followed series: resume saved episode and update its card on exit', 'follow-pgc', async page => {
  const { card, streams } = await openFollowedSeries(page, { progress: { last_ep_id: 223, last_time: 42 } });
  const stream = ['223', '334', '80'];
  assert.deepEqual(streams, [stream]);
  assert.deepEqual(await page.evaluate(() => window.__probe.positions), [42]);
  await page.locator('video').evaluate(v => {
    Object.defineProperty(v, 'currentTime', { configurable: true, value: 55 });
    v.dispatchEvent(new Event('timeupdate'));
  });
  await leavePlayer(page);
  await card.getByText('第2话 · 0:55', { exact: true }).waitFor();
  assert.equal(await card.locator('.video-card-progress i').evaluate(el => el.style.width), '55%');

  // The mocked account still reports 42s, so only the local checkpoint can resume at 55s.
  await card.click();
  await page.waitForFunction(() => window.__probe.positions.length === 2 || document.querySelector('.player-error'));
  assert.deepEqual(streams, [stream, stream]);
  assert.deepEqual(await page.evaluate(() => window.__probe.positions), [42, 55]);
});

for (const [shape, fields] of Object.entries({
  'season URL': { url: 'https://www.bilibili.com/bangumi/play/ss111' },
  'episode ID': { ep_id: 222 },
  'season ID': { season_id: 111 },
  'season with episodes': { season_id: 111, eps: [{ id: 222 }] },
})) {
  await run('PGC search keeps episode identity: ' + shape, 'pgc-success', async page => {
    const { seasons, streams } = await pgcFixture(page, [{ id: 222, cid: 333, title: '1', aid: 405 }]);
    await page.route('**/search/type?**', route => {
      const type = new URL(route.request().url()).searchParams.get('search_type');
      const result = type === 'video' ? { title: '普通视频', bvid: 'BVfixture123', author: '作者' }
        : { ...fields, title: '本地测试剧集', media_id: 123, season_type_name: '番剧' };
      return route.fulfill({ json: { code: 0, data: { numPages: 1, result: [result] } } });
    });
    await page.locator('.sidebar-item').filter({ hasText: '搜索' }).click();
    await page.locator('.search-input').fill('本地测试剧集');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.search-results-grid .focused');
    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowRight']) await page.keyboard.press(key);
    await page.locator('.video-card-title').filter({ hasText: '本地测试剧集' }).first().waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.player-error') || window.__probe.mpds.length > 0);
    assert.equal(seasons[0], fields.ep_id || fields.eps ? '222' : '111', 'season lookup needs the correct season or episode ID');
    assert.deepEqual(streams[0], ['222', '333', '80']);
    await page.keyboard.press('ArrowUp');
    await openSetting(page, 'quality');
    await page.locator('.quality-option').filter({ hasText: '360P' }).click();
    await page.waitForFunction(() => window.__probe.mpds.length >= 2 || document.querySelector('.player-error'));
    assert.deepEqual(streams[1], ['222', '333', '16']);
    assert.equal(seasons.length, 1, 'the episode shelf must reuse the startup lookup');
    assert.equal(await page.locator('.player-error').count(), 0);
  });
}

for (const [name, fields, expected] of [
  ['unlisted episode', { epid: 999 }, ['999', null, '80']],
  ['later CID', { seasonId: 111, cid: 334 }, ['223', '334', '80']],
  ['unknown CID', { seasonId: 111, cid: 888 }, null],
]) {
  await run('PGC keeps explicit identity: ' + name, 'pgc-success', async page => {
    const { streams } = await pgcFixture(page, [{ id: 222, cid: 333 }, { id: '223', cid: '334' }]);
    await page.evaluate(fields => window.__openVideo({ isBangumi: true, ...fields }), fields);
    if (expected) await page.waitForFunction(() => window.__probe.mpds.length > 0);
    else await page.locator('.player-error').waitFor();
    assert.deepEqual(streams, expected ? [expected] : []);
  });
}

await run('PGC remote reaches an episode beyond the first 60', 'pgc-success', async page => {
  const episodes = Array.from({ length: 64 }, (_, i) => ({ id: 222 + i, cid: 333 + i, title: String(i + 1) }));
  const { streams } = await pgcFixture(page, episodes);
  await page.evaluate(() => window.__openVideo({ isBangumi: true, seasonId: 111 }));
  await page.locator('.related-card').first().waitFor({ state: 'attached' });
  assert.equal(await page.locator('.related-card').count(), 24);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const focused = page.locator('.related-card.focused');
  await focused.waitFor();
  for (let row = 0; row < 15; row++) await page.keyboard.press('ArrowDown');
  await page.locator('.related-card.focused[data-shelf-index="60"]').waitFor();
  assert.match(await focused.innerText(), /61/);
  assert.ok(await page.locator('.related-card').count() <= 24);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__probe.mpds.length > 1);
  assert.deepEqual(streams, [['222', '333', '80'], ['282', '393', '80']]);
});

await run('PGC autoplay advances within the season then stops', 'pgc-success', async page => {
  const episodes = [{ id: 0 }, { id: '222', cid: 333, title: '1' }, { ep_id: 223, cid: 334, title: '2' }];
  const { streams } = await pgcFixture(page, episodes);
  await page.evaluate(() => window.__openVideo({ isBangumi: true, seasonId: 111 }));
  await page.locator('.related-card').first().waitFor({ state: 'attached' });
  const end = () => page.evaluate(() => document.querySelector('video').dispatchEvent(new Event('ended')));
  await end();
  await page.waitForFunction(() => window.__probe.mpds.length === 2 && document.querySelectorAll('.related-card').length === 2);
  assert.deepEqual(streams, [['222', '333', '80'], ['223', '334', '80']]);
  await end();
  await page.locator('.recommendations-open').waitFor();
  assert.doesNotMatch(await page.locator('body').innerText(), /秒后自动播放/);
  assert.equal(await page.evaluate(() => window.__probe.mpds.length), 2);
});

for (const finish of ['exit', 'ended']) await run('PGC MP4 preview preserves full episode progress: ' + finish, 'pgc-preview', async (page, calls) => {
  await page.clock.install();
  const { streams } = await pgcFixture(page, [{ id: 222, cid: 333, title: '1' }, { id: 223, cid: 334, title: '2' }]);
  const clip = 'https://media.bilivideo.com/upgcxcode/preview.mp4?sign=test%2Btoken';
  await page.route('**/pgc/player/web/v2/playurl?**', route => route.fulfill({ json: { code: 0, result: {
    video_info: { is_preview: 1, error_code: -10403, quality: 64, format: 'mp4', type: 'MP4',
      is_drm: false, timelength: 2942953, durl: [{ url: clip, length: 180180 }] },
  } } }));
  let heartbeats = 0;
  page.on('request', request => { if (new URL(request.url()).pathname.endsWith('/heartbeat')) heartbeats++; });
  await page.evaluate(captureNativeSources);
  const saved = await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.__probe.startedAt = this.currentTime;
      return play.call(this);
    };
    const store = window.__appStorage;
    store.setProxyUrl('http://127.0.0.1:9527');
    store.setProgress('BVpreview', 67, 2943, 333);
    window.__openVideo({ isBangumi: true, bvid: 'BVpreview', epid: 222, cid: 333, resumeMode: 'at', progress: 67 });
    return localStorage.getItem('bili_progress');
  });
  await page.waitForFunction(() => window.__probe.nativeSources.length || window.__probe.loads || document.querySelector('.player-error'));
  assert.deepEqual(await page.evaluate(() => window.__probe.nativeSources), [
    { connected: true, value: clip.replace('https://', 'http://127.0.0.1:9527/proxy/') },
  ]);
  const video = page.locator('video');
  await video.evaluate(v => {
    Object.defineProperties(v, {
      duration: { configurable: true, value: 180.18 },
      readyState: { configurable: true, value: 4 },
      paused: { configurable: true, value: false },
      currentTime: { configurable: true, writable: true, value: v.currentTime },
    });
    for (const name of ['loadedmetadata', 'loadeddata', 'canplay', 'playing']) v.dispatchEvent(new Event(name));
  });
  await page.locator('.player-page .loading').waitFor({ state: 'hidden' });
  if (await page.locator('.player-controls.hidden').count()) await page.keyboard.press('ArrowUp');
  await page.locator('.player-page').getByText(/试看/).first().waitFor();
  assert.equal(await page.evaluate(() => window.__probe.startedAt), 0, 'A preview must start at zero');
  assert.equal(await video.evaluate(v => v.currentTime), 0, 'Metadata must not seek to the full episode resume point');
  await video.evaluate(v => { v.currentTime = 42; });
  await page.clock.fastForward(16000); // cross the periodic heartbeat
  if (finish === 'ended') {
    await page.locator('.related-card').nth(1).waitFor({ state: 'attached' });
    await video.evaluate(v => { v.currentTime = v.duration; v.dispatchEvent(new Event('ended')); });
    await page.locator('.recommendations-open').waitFor();
    await page.clock.fastForward(11000);
    assert.doesNotMatch(await page.locator('body').innerText(), /秒后自动播放/);
  }
  await leavePlayer(page);
  assert.deepEqual(streams, [['222', '333', '80']], 'No retry or automatic next episode');
  assert.equal(calls.playurl, 0, 'No fallback to the ordinary video endpoint');
  assert.equal(await page.evaluate(() => window.__probe.loads), 0);
  assert.equal(heartbeats, 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('bili_progress')), saved);
});

for (const mode of ['pgc-success','pgc-region','pgc-voucher']) await run('PGC result envelope and refusal: '+mode,mode,async(page,calls)=>{
 await page.evaluate(()=>window.__openVideo({isBangumi:true,epid:123,cid:456,resumeMode:'none'}));
 if(mode==='pgc-success') { await page.waitForFunction(()=>window.__probe.loads===1);assert.equal((await report(page)).startup.stages.url.hasStream,true); }
 else {
   await page.waitForFunction(()=>!!document.querySelector('.player-error'));
   assert.equal(await page.evaluate(()=>window.__probe.loads),0);assert.equal(calls.playurl,1);
   assert.ok((await page.locator('body').innerText()).includes(mode==='pgc-region'?'当前地区不可观看':'风控校验未通过'));
   assert.equal((await report(page)).startup.stages.url.hasStream,false);
 }
});
await run('voucher-only playurl shows risk error without decoder or retry loop','risk-voucher',async(page,calls)=>{
 await open(page);await page.waitForSelector('.player-error');
 assert.match(await page.locator('.player-error').innerText(),/风控/);
 assert.equal(calls.playurl,1);assert.equal(await page.evaluate(()=>window.__probe.loads),0);
});
await run('Nerd info defaults hidden and keeps everyday quality controls','premium',async page=>{
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1&&!document.querySelector('.loading'));
 await page.keyboard.press('ArrowUp');
 assert.equal(await page.locator('.nerd-info,.player-audio-format').count(),0);
 await page.locator('.player-btns [data-control="settings"]').click();
 assert.ok((await page.locator('.player-more-panel [data-control="quality"]').textContent()).includes('1080P'));
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('.player-btns [data-control="settings"].focused').count(),1);
});
await run('Nerd setting is reachable by wheel when signed out','fonts',async page=>{
 await page.locator('[data-focus-id="sidebar-13-0"]').click();
 // Wait for sidebar entry before navigating. Use the running app's focus
 // registry even when Vite has versioned the module URL after an edit.
 await page.locator('.settings-row.focused[data-focus-id="content-0-0"]').waitFor();
 const rows = await page.locator('.config-options .settings-row').count();
 const language = page.locator('.settings-row.focused[data-focus-id="content-10-0"]');
 for (let row = 0; row < rows && !await language.count(); row++) await page.keyboard.press('ArrowDown');
 assert.equal(await language.count(), 1, 'remote reaches language before scrolling to Nerd');
 await page.mouse.move(1000,500);await page.mouse.wheel(0,120);
 await page.waitForFunction(()=>document.querySelector('.settings-row.focused')?.textContent.includes('Nerd'));
});
await run('Nerd switch persists by remote and reports actual completed media bytes','nerd',async page=>{
 await page.locator('[data-focus-id="sidebar-13-0"]').click();
 const toggle=page.getByRole('switch',{name:'Nerd 信息'});
 await toggle.click();assert.equal(await toggle.getAttribute('aria-checked'),'true');
 await page.keyboard.press('Enter');assert.equal(await toggle.getAttribute('aria-checked'),'false');
 await page.keyboard.press('Enter');assert.equal(await toggle.getAttribute('aria-checked'),'true');
 await page.reload();await page.waitForFunction(()=>!!window.__openVideo);
 await open(page);await page.waitForFunction(()=>window.__probe.loads===1&&!document.querySelector('.loading'));
 await page.waitForSelector('.nerd-info');
 await page.evaluate(()=>{window.__shakaPlayer.getVariantTracks=()=>[{active:true,videoCodec:'hvc1.2.4.L153',audioCodec:'mp4a.40.2',frameRate:60}];Object.defineProperty(document.querySelector('video'),'videoWidth',{configurable:true,value:3840});Object.defineProperty(document.querySelector('video'),'videoHeight',{configurable:true,value:2160});window.__shakaPlayer.getNetworkingEngine().response(1,{uri:'https://media.example/video?secret=hidden',data:new ArrayBuffer(1048576)},{});});
 await page.waitForFunction(()=>document.querySelector('.nerd-info').textContent.includes('1.00 MiB'));
 const text=await page.locator('.nerd-info').innerText();
 assert.match(text,/media.example/);assert.doesNotMatch(text,/secret|hidden/);
 assert.match(text,/mp4a.40.2/);assert.match(text,/3840 × 2160 · 60 fps/);
 await page.screenshot({path:output+'/nerd-info.png'});
 await page.keyboard.press('Escape');
 await page.locator('[data-focus-id="sidebar-13-0"]').click();
 await page.getByRole('switch',{name:'Nerd 信息'}).click();
 await open(page);await page.waitForFunction(()=>!document.querySelector('.loading'));
 assert.equal(await page.locator('.nerd-info').count(),0);
});
await writeFile(`${output}/results.json`,JSON.stringify(results,null,2));await browser.close();
console.log(`${results.filter(r=>r.pass).length}/${results.length} passed`);process.exitCode=results.some(r=>!r.pass)?1:0;
