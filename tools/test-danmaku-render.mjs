// The real React/CSS layer under a 6x CPU throttle; media decoding is separate.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const output=process.env.DANMAKU_OUTPUT||'/tmp/bili-danmaku';
const baseURL=process.env.DANMAKU_BASE_URL||'http://127.0.0.1:5173';
const viteOrigin=new URL(baseURL).origin;
await mkdir(output,{recursive:true});
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:1920,height:1080},serviceWorkers:'block'});
await page.routeWebSocket('**/*',socket=>socket.close());
await page.route('**/*',route=>new URL(route.request().url()).origin===viteOrigin?route.continue():route.abort());
await page.goto(baseURL);
await page.waitForFunction(()=>!!window.__openVideo);
const cdp=await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate',{rate:6});
await page.evaluate(async()=>{
 const {default:React}=await import('/node_modules/.vite/deps/react.js');
 const {default:{createRoot}}=await import('/node_modules/.vite/deps/react-dom_client.js');
 const {default:Layer}=await import('/src/player/DanmakuLayer.jsx');
 const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:1920px;height:1080px;background:#242424;z-index:99999';document.body.appendChild(host);
 const root=createRoot(host);window.__dmHost=host;window.__reads=0;
 window.__list=Array.from({length:100000},(_,i)=>({get time(){window.__reads++;return i/10},text:'弹幕 '+i,mode:1}));
 window.__props={danmakus:window.__list,currentTime:3500,enabled:true};
 window.__draw=async patch=>{Object.assign(window.__props,patch);root.render(React.createElement(Layer,window.__props));await new Promise(r=>setTimeout(r,120));};
});
const results=[];
async function test(name,fn){try{await fn();results.push({name,pass:true});console.log('PASS',name);}catch(e){results.push({name,pass:false,error:e.message});console.log('FAIL',name,e.message);}}
await test('late-video lookup has bounded work',async()=>{
 await page.evaluate(()=>window.__draw({}));
 const reads=await page.evaluate(()=>window.__reads);results.push({measurement:'time field reads at 3500s / 100000 comments',value:reads});
 assert.ok(reads<200,'time reads='+reads);
});
await test('dense comments have a bounded number of animation layers',async()=>{
 const max=await page.evaluate(async()=>{
   const list=Array.from({length:10000},(_,i)=>({time:i/500,text:'密集弹幕 '+i,mode:1}));
   let max=0;
   for(let t=0;t<7;t+=.5){await window.__draw({danmakus:list,currentTime:t});max=Math.max(max,document.querySelectorAll('.danmaku-item').length);}
   return max;
 });results.push({measurement:'peak animated nodes',value:max});assert.ok(max<=24,'animated nodes='+max);
});
await test('forward seek clears the old screen and backward seek replays',async()=>{
 await page.evaluate(()=>window.__draw({danmakus:[{time:1,text:'开头'},{time:100,text:'后段'}],currentTime:1}));
 assert.equal(await page.locator('.danmaku-item').first().textContent(),'开头');
 await page.evaluate(()=>window.__draw({currentTime:100}));
 assert.deepEqual(await page.locator('.danmaku-item').allTextContents(),['后段']);
 await page.evaluate(()=>window.__draw({currentTime:1}));
 assert.deepEqual(await page.locator('.danmaku-item').allTextContents(),['开头']);
});
await test('paused animations freeze and resume; hidden layer resets',async()=>{
 await page.evaluate(()=>window.__draw({paused:true}));
 assert.equal(await page.locator('.danmaku-item').first().evaluate(el=>getComputedStyle(el).animationPlayState),'paused');
 await page.evaluate(()=>window.__draw({paused:false}));
 assert.equal(await page.locator('.danmaku-item').first().evaluate(el=>getComputedStyle(el).animationPlayState),'running');
 await page.evaluate(()=>window.__draw({enabled:false}));assert.equal(await page.locator('.danmaku-item').count(),0);
 await page.evaluate(()=>window.__draw({enabled:true}));assert.equal(await page.locator('.danmaku-item').count(),1);
});
await test('translation retries preserve original indices and do not flash Chinese',async()=>{
 await page.evaluate(()=>{window.__translated=false;return window.__draw({danmakus:[{time:0,text:'过去'},{time:1,text:'中文'}],currentTime:1,mtRef:{current:{get:i=>window.__translated?'Translated '+i:null}}});});
 assert.equal(await page.locator('.danmaku-item').count(),0);
 await page.evaluate(()=>{window.__translated=true;return window.__draw({currentTime:1.1});});
 assert.deepEqual(await page.locator('.danmaku-item').allTextContents(),['Translated 1']);
});
await test('font scales, animation cleanup and repeat render do not duplicate',async()=>{
 await page.evaluate(()=>window.__draw({fontScale:1.6,mtRef:null,danmakus:[{time:2,text:'大字号弹幕',size:28}],currentTime:2}));
 assert.equal(await page.locator('.danmaku-item').first().evaluate(el=>getComputedStyle(el).fontSize),'45px');
 await page.evaluate(()=>window.__draw({currentTime:2.1}));assert.equal(await page.locator('.danmaku-item').count(),1);
 await page.waitForTimeout(1600);
 await page.screenshot({path:output+'/danmaku.png'});
 await page.locator('.danmaku-item').evaluateAll(els=>els.forEach(el=>{el.style.animationDuration='0.02s';}));
 await page.waitForFunction(()=>document.querySelectorAll('.danmaku-item').length===0);
 assert.equal(await page.locator('.danmaku-item').count(),0);
});
await test('fixed, reverse and colored types respect filters and area bounds',async()=>{
 await page.evaluate(()=>window.__draw({fontScale:1.6,mtRef:null,settings:{danmakuArea:.25,danmakuOpacity:.5,danmakuOutline:0,danmakuWeight:700},danmakus:[{time:2,mode:5,text:'top'},{time:2,mode:4,text:'bottom'},{time:2,mode:6,text:'reverse'}],currentTime:2}));
 assert.equal(await page.locator('.danmaku-fixed').count(),2);
 const rows=await page.locator('.danmaku-item').evaluateAll(es=>es.map(e=>({top:parseFloat(e.style.top),height:e.offsetHeight,opacity:e.style.opacity,weight:e.style.fontWeight,shadow:e.style.textShadow})));
 assert.ok(rows.every(r=>r.top+r.height<=255 && r.opacity==='0.5' && r.weight==='700' && r.shadow==='none'),JSON.stringify(rows));
 await page.evaluate(()=>window.__draw({fontScale:1,settings:{danmakuTop:false,danmakuBottom:false,danmakuColor:false},danmakus:[{time:2,mode:5,text:'top'},{time:2,mode:4,text:'bottom'},{time:2,mode:1,color:'#ff0000',text:'color'},{time:2,mode:6,text:'reverse'},{time:2,mode:7,text:'advanced'}]}));
 assert.deepEqual(await page.locator('.danmaku-item').allTextContents(),['reverse']);
 assert.equal(await page.locator('.danmaku-reverse').count(),1);
});
await test('compact spacing fits more safe lanes without raising density cap',async()=>{
 const result=await page.evaluate(async()=>{
  const m=await import('/src/player/danmakuSettings.js');const rows=[];
  for(const scale of [.8,1,1.3,1.6])for(const outline of [0,1,2]){
   const regular=m.danmakuLaneHeight({danmakuDensity:48,danmakuScale:scale,danmakuOutline:outline});
   const compact=m.danmakuLaneHeight({danmakuDensity:48,danmakuScale:scale,danmakuOutline:outline,danmakuGap:2});
   rows.push({regular,compact,min:Math.ceil(36*scale*1.25)+2*outline+2});
  }
  await window.__draw({enabled:true,paused:false,fontScale:1.6,settings:{danmakuDensity:48,danmakuOutline:2,danmakuGap:2},danmakus:Array.from({length:60},(_,i)=>({time:0,text:'紧凑弹幕 '+i,size:36,mode:5})),currentTime:0});
  const bounds=[...document.querySelectorAll('.danmaku-item')].map(e=>({top:parseFloat(e.style.top),height:e.offsetHeight}));
  return {rows,bounds,normal:m.normalizeDanmaku({}).danmakuGap,invalid:m.normalizeDanmaku({danmakuGap:-2}).danmakuGap};
 });
 assert.ok(result.rows.every(r=>r.compact<r.regular&&r.compact>=r.min));assert.equal(result.normal,8);assert.equal(result.invalid,8);
 assert.ok(result.bounds.length>1&&result.bounds.length<=48);
 for(let i=1;i<result.bounds.length;i++)assert.ok(result.bounds[i].top>=result.bounds[i-1].top+result.bounds[i-1].height+4,'large outlined comments do not overlap');
 await page.screenshot({path:output+'/compact-spacing.png'});
 results.push({measurement:'compact lane geometry',value:result});
});
await test('density caps and speed are applied; invalid options fall back safely',async()=>{
 const counts=[];
 for(const density of [12,24,48]){
  counts.push(await page.evaluate(async density=>{
   const list=Array.from({length:300},(_,i)=>({time:i/100,text:'短'}));
   await window.__draw({settings:{danmakuDensity:density},danmakus:list,currentTime:0});
   for(let t=.5;t<3;t+=.5){await new Promise(r=>setTimeout(r,500));await window.__draw({currentTime:t});}
   return document.querySelectorAll('.danmaku-item').length;
  },density));
 }
 assert.deepEqual(counts,[12,24,48]);
 const durations=[];
 for(const speed of [.75,1.5]){
  await page.evaluate(speed=>window.__draw({settings:{danmakuSpeed:speed},danmakus:[{time:1,text:'same'}],currentTime:1}),speed);
  durations.push(await page.locator('.danmaku-item').evaluate(e=>parseFloat(e.style.animationDuration)));
 }
 assert.ok(Math.abs(durations[0]/durations[1]-2)<.001);
 await page.evaluate(()=>window.__draw({fontScale:Infinity,settings:{danmakuArea:-2,danmakuDensity:99999},danmakus:[{time:1,text:'safe'}],currentTime:1}));
 assert.equal(await page.locator('.danmaku-item').evaluate(e=>e.style.fontSize),'28px');
});
await test('lane spacing uses animation time rather than accelerated media time',async()=>{
 await page.evaluate(()=>window.__draw({fontScale:1,settings:{danmakuDensity:48},danmakus:[...Array.from({length:40},()=>({time:0,text:'long enough to occupy lane'})),...Array.from({length:40},()=>({time:1,text:'next'}))],currentTime:0}));
 const first=await page.locator('.danmaku-item').count();assert.ok(first>0 && first<40);
 await page.evaluate(()=>window.__draw({currentTime:1}));
 assert.equal(await page.locator('.danmaku-item').count(),first,'a media-time jump must not free lanes before the text has moved');
});
await test('live overlay shares appearance and clears lanes on toggle',async()=>{
 await page.evaluate(async()=>{
  const {default:React}=await import('/node_modules/.vite/deps/react.js');
  const {default:{createRoot}}=await import('/node_modules/.vite/deps/react-dom_client.js');
  const {default:Live}=await import('/src/player/LiveDanmakuLayer.jsx');
  const host=document.createElement('div');host.id='live-fixture';document.body.appendChild(host);
  const root=createRoot(host),ref=React.createRef();
  window.__liveDraw=async enabled=>{root.render(React.createElement(Live,{ref,enabled,settings:{danmakuScale:1.6,danmakuArea:.25,danmakuOpacity:.25,danmakuDensity:12}}));await new Promise(r=>setTimeout(r,100));};
  window.__liveRef=ref;await window.__liveDraw(true);
  for(let i=0;i<100;i++)ref.current.push('live '+i);
 });
 const nodes=await page.locator('#live-fixture .danmaku-item').evaluateAll(es=>es.map(e=>({size:e.style.fontSize,opacity:e.style.opacity,top:parseFloat(e.style.top),height:e.offsetHeight})));
 assert.ok(nodes.length>0 && nodes.length<=12);assert.ok(nodes.every(n=>n.size==='45px'&&n.opacity==='0.25'&&n.top+n.height<=255));
 await page.evaluate(async()=>{await window.__liveDraw(false);await window.__liveDraw(true);window.__liveRef.current.push('fresh');});
 assert.deepEqual(await page.locator('#live-fixture .danmaku-item').allTextContents(),['fresh']);
});
await test('segment boundary updates preserve active nodes and stable IDs',async()=>{
 await page.evaluate(()=>window.__draw({fontScale:1,preserveOnAppend:true,settings:{},danmakus:[{id:'previous',time:359.8,text:'keep me'}],currentTime:359.8}));
 await page.evaluate(()=>{window.__kept=document.querySelector('.danmaku-item');});
 await page.evaluate(()=>window.__draw({danmakus:[{id:'previous',time:359.8,text:'keep me'},{id:'next',time:360.1,text:'next'}],currentTime:360.1}));
 assert.ok(await page.evaluate(()=>window.__kept.isConnected));
 assert.equal((await page.locator('.danmaku-item').allTextContents()).filter(x=>x==='keep me').length,1);
 await page.evaluate(()=>window.__draw({preserveOnAppend:false,enabled:false}));
});
await test('issue 73 counts only arrived duplicates in place across segments, and resets on seek', async () => {
 const items = page.locator('.danmaku-item').filter({hasText:'2333'});
 const times = [359.7, 359.95, 360.2];
 const burst = Array.from({length:42}, (_, i) => ({id:'burst-'+i, time:times[i] ?? 360.4, text:'2333'}));
 const later = {id:'later', time:420, text:'2333'};
 const draw = patch => page.evaluate(props => window.__draw(props), patch);
 await draw({enabled:true, preserveOnAppend:true, currentTime:359.7, settings:{danmakuMerge:true}, danmakus:burst.slice(0,2)});
 // The second comment is inside the usual 300 ms lookahead but has not arrived yet.
 assert.deepEqual(await items.allTextContents(), ['2333']);
 const original = await items.elementHandle();
 const track = await original.evaluate(el => el.style.top);
 let pinnedAt;
 const checkCount = async n => {
  await page.waitForFunction(({item,n}) => item.isConnected && item.textContent === '2333 ×'+n, {item:original,n}, {timeout:5000});
  assert.equal(await items.count(), 1);
  const pin = await original.evaluate(async el => {
   const animation = el.getAnimations().find(a => a.animationName === 'danmaku-merged-stay');
   await animation?.ready;
   const rect = el.getBoundingClientRect(), area = el.parentNode.getBoundingClientRect();
   return {start:animation?.startTime, offset:(rect.left+rect.right-area.left-area.right)/2, track:el.style.top};
  });
  assert.equal(pin.track, track, 'stay on the original lane');
  assert.ok(Math.abs(pin.offset) <= 1, 'the merged message must be horizontally centered');
  assert.ok(Number.isFinite(pin.start));
  pinnedAt ??= pin.start;
  assert.equal(pin.start, pinnedAt, 'the pinned message does not restart as the count grows');
 };
 await draw({currentTime:359.95});
 await checkCount(2);
 await draw({currentTime:360.2, danmakus:[...burst,later]});
 await checkCount(3);

 // When several messages arrive on the same media tick, the count must visibly grow.
 const changes = await original.evaluateHandle(el => {
  const steps = [];
  const observer = new MutationObserver(() => steps.push(Number(el.textContent.split('×')[1])));
  observer.observe(el, {subtree:true, childList:true, characterData:true});
  return {steps,observer};
 });
 await draw({currentTime:360.4});
 await checkCount(42);
 const steps = await changes.evaluate(({steps,observer}) => { observer.disconnect(); return steps; });
 assert.ok(steps.some(n => n > 3 && n < 42), 'burst cannot jump directly from ×3 to ×42');
 await draw({currentTime:360.5});
 assert.deepEqual(await items.allTextContents(), ['2333 ×42']);
 await page.screenshot({path:output+'/issue73-danmaku-centered.png'});
 await draw({currentTime:420});
 assert.deepEqual(await items.allTextContents(), ['2333']);
 await draw({currentTime:359.7});
 assert.deepEqual(await items.allTextContents(), ['2333']);
 await draw({settings:{danmakuMerge:false}, currentTime:359.95, danmakus:burst.slice(0,2)});
 assert.deepEqual(await items.allTextContents(), ['2333','2333']);
 await draw({preserveOnAppend:false, enabled:false});
});
await test('combo tiers emphasize only the counter and its animation leaves the message pinned', async () => {
 const colors = [];
 let previousRatio = 1.2;
 const burst = Array.from({length:100}, (_,i) => ({text:'高能',time:i < 2 ? 0 : i < 10 ? .25 : .5}));
 const draw = props => page.evaluate(p => window.__draw(p),props);
 await page.evaluate(() => {
  window.__dmHost.onanimationend = e => {
   if (e.target.matches('.danmaku-count')) window.__endedCount = e.target;
  };
 });
 try {
  await draw({enabled:true,fontScale:1,currentTime:0,settings:{danmakuMerge:true,danmakuWeight:400},
   danmakus:[{time:0,text:'普通',color:'#33ccff'},...burst]});
  await page.waitForFunction(() => !!window.__endedCount, null, {timeout:3000});
  for (const [time,n] of [[0,2],[.25,10],[.5,100]]) {
   if (time) await draw({currentTime:time});
   await page.waitForFunction(n => window.__endedCount.isConnected && window.__endedCount.textContent === ' ×'+n,n,{timeout:3000});
   const style = await page.evaluate(() => {
    const badge = window.__endedCount, value = getComputedStyle(badge);
    const body = getComputedStyle(badge.parentNode.querySelector('.danmaku-merged-text'));
    return {color:value.color,weight:value.fontWeight,ratio:parseFloat(value.fontSize)/parseFloat(body.fontSize)};
   });
   assert.equal(style.weight,'900');
   assert.ok(style.ratio > previousRatio, 'counter should grow at ×'+n);
   previousRatio = style.ratio;
   colors.push(style.color);
  }
  assert.equal(new Set(colors).size,3,'distinct colors at ×2, ×10 and ×100');
  const plain = page.locator('.danmaku-item').filter({hasText:'普通'});
  assert.deepEqual(await plain.evaluate(el => {
   const s = getComputedStyle(el);
   return [el.textContent,s.fontSize,s.fontWeight,s.color,s.animationName];
  }),['普通','28px','400','rgb(51, 204, 255)','danmaku-scroll']);
 } finally {
  await page.evaluate(() => { window.__dmHost.onanimationend = null; delete window.__endedCount; });
  await draw({enabled:false});
 }
});
await test('reduced motion keeps a large ×100 readable beside an ellipsized message', async () => {
 await page.emulateMedia({reducedMotion:'reduce'});
 try {
  await page.evaluate(() => {
   window.__dmHost.onanimationstart = e => {
    if (e.target.matches('.danmaku-count')) window.__countMoved = true;
   };
   return window.__draw({enabled:true,fontScale:1.6,currentTime:0,settings:{danmakuMerge:true},
    danmakus:Array.from({length:100},()=>({time:0,size:36,text:'超长弹幕'.repeat(50)}))});
  });
  await page.waitForFunction(() => window.__dmHost.querySelector('.danmaku-count')?.textContent === ' ×100',null,{timeout:4000});
  const result = await page.evaluate(() => {
   const host = window.__dmHost, badge = host.querySelector('.danmaku-count'), item = badge.parentNode;
   const label = item.querySelector('.danmaku-merged-text'), area = item.parentNode.getBoundingClientRect();
   const fits = [item,label,badge].every(el => {
    const r = el.getBoundingClientRect();
    return r.width>0 && r.left>=area.left && r.right<=area.right && r.top>=area.top && r.bottom<=area.bottom;
   });
   return {fits,clipped:label.scrollWidth>label.clientWidth && getComputedStyle(label).textOverflow==='ellipsis',
    animation:getComputedStyle(badge).animationName,moved:!!window.__countMoved};
  });
  assert.deepEqual(result,{fits:true,clipped:true,animation:'none',moved:false});
 } finally {
  await page.evaluate(() => { window.__dmHost.onanimationstart = null; delete window.__countMoved; });
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(() => window.__draw({enabled:false}));
 }
});
await test('density adjusts safe lane geometry and measurement cache stays bounded',async()=>{
 const result=await page.evaluate(async()=>{
  const m=await import('/src/player/danmakuSettings.js');
  const heights=[12,24,48].map(d=>m.danmakuLaneHeight({danmakuDensity:d,danmakuScale:1.6,danmakuOutline:2}));
  const c=document.createElement('div');
  for(let i=0;i<800;i++){m.appendDanmaku(c,[],{mode:1},'unique '+i,0,{});c.textContent='';}
  return {heights,cache:m.danmakuMeasureStats()};
 });assert.ok(result.heights[0]>result.heights[1]&&result.heights[1]>result.heights[2]);
 assert.ok(result.heights[2]>=36*1.6*1.25+4);assert.ok(result.cache.cached<=512);
});
await test('busy lanes retry briefly without duplicating or replaying expired comments',async()=>{
 await page.evaluate(()=>window.__draw({enabled:true,paused:false,fontScale:1.6,settings:{danmakuDensity:48,danmakuArea:.25},danmakus:Array.from({length:6},(_,i)=>({time:0,text:'x'+i})),currentTime:0}));
 const first=await page.locator('.danmaku-item').count();assert.ok(first>0&&first<4);
 await page.waitForTimeout(800);await page.evaluate(()=>window.__draw({currentTime:.8}));
 const texts=await page.locator('.danmaku-item').allTextContents();assert.ok(texts.length>first);assert.equal(new Set(texts).size,texts.length);
 await page.evaluate(()=>window.__draw({currentTime:1.2}));
 assert.equal(await page.locator('.danmaku-item').count(),texts.length);
});
await test('all appearance steps produce distinct rendered styles and area bounds',async()=>{
 await page.evaluate(()=>document.querySelector('#live-fixture')?.remove());
 const samples=[];
 for(const [key,values,property,expected] of [
  ['danmakuScale',[.8,1,1.3,1.6],'fontSize',['22px','28px','36px','45px']],
  ['danmakuOpacity',[.25,.5,.75,1],'opacity',['0.25','0.5','0.75','1']],
  ['danmakuWeight',[400,600,700],'fontWeight',['400','600','700']],
 ]){
  const actual=[];
  for(const value of values){
   await page.evaluate(({key,value})=>window.__draw({fontScale:key==='danmakuScale'?value:1,settings:{[key]:value},danmakus:[{time:1,text:'step',mode:5}],currentTime:1}),{key,value});
   actual.push(await page.locator('.danmaku-item').first().evaluate((e,p)=>getComputedStyle(e)[p],property));
  }
  assert.deepEqual(actual,expected);samples.push({key,values,actual});
 }
 const shadows=[];
 for(const outline of [0,1,2]){
  await page.evaluate(outline=>window.__draw({settings:{danmakuOutline:outline}}),outline);
  shadows.push(await page.locator('.danmaku-item').first().evaluate(e=>getComputedStyle(e).textShadow));
 }
 assert.equal(shadows[0],'none');assert.notEqual(shadows[1],shadows[2]);
 const bottoms=[];
 for(const area of [.25,.5,.75,1]){
  await page.evaluate(area=>window.__draw({settings:{danmakuArea:area},danmakus:[{time:1,text:'bottom',mode:4}]}),area);
  const bottom=await page.locator('.danmaku-item').first().evaluate(e=>e.offsetTop+e.offsetHeight);assert.ok(bottom<=1020*area);bottoms.push(bottom);
 }
 assert.ok(bottoms.every((v,i)=>!i||v>bottoms[i-1]));
 const durations=[];
 for(const speed of [.75,1,1.5]){
  await page.evaluate(speed=>window.__draw({settings:{danmakuSpeed:speed},danmakus:[{time:1,text:'same',mode:1}]}),speed);
  durations.push(await page.locator('.danmaku-item').first().evaluate(e=>parseFloat(getComputedStyle(e).animationDuration)));
 }
 assert.ok(Math.abs(durations[0]*.75-durations[1])<.01&&Math.abs(durations[2]*1.5-durations[1])<.01);
 results.push({appearanceSteps:samples,shadows,bottoms,durations});
});
await writeFile(output+'/results.json',JSON.stringify({cpuThrottle:6,results},null,2));
await browser.close();if(results.some(x=>x.pass===false))process.exitCode=1;
