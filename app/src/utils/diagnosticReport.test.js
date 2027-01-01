import test from 'node:test';
import assert from 'node:assert/strict';
import { describePlayResponse, diagnosticError, buildDiagnosticReport, buildDiagnosticFeedback, diagnosticReportText, diagnosticIssueUrl, DIAGNOSTIC_STAGES } from './diagnosticReport.js';
import { createStartupTrace } from '../player/startupTrace.js';

const secret = 'PRIVATE_USER_93 SESSDATA=cookie-secret token=signed-secret 192.168.7.18 2001:db8::12 BV1privateTitle';
const mediaUrl = 'https://192.168.7.18/watch/BV1privateTitle?token=signed-secret';
const base = { version: '2.4.0', chromeMajor: 120, nodeVersion: 'v16.20.2', platform: 'tv', route: 'auto' };

test('regression #50/#51/#52: -351/-352 remain machine-readable, not a lone B', () => {
  for (const code of [-351, -352]) {
    const response = describePlayResponse({code, message: 'B站 风控校验未通过 ' + secret});
    const input = {...base, checks: [{stage:'playurl', ...response, ms:80}]};
    const text = diagnosticReportText(input);
    assert.match(text, new RegExp('\\[fail\\] playurl code=' + code));
    assert.match(text, /hasStream=no/);
    assert.doesNotMatch(text, /PRIVATE|cookie|token|192\.168|BV1private/);
    assert.equal(new URL(diagnosticIssueUrl(input)).searchParams.get('body'), text);
    const legacy = String('B站 风控校验未通过').replace(/[^\x20-\x7e]/g, '').trim();
    assert.equal(legacy, 'B', 'old ASCII filtering demonstrably loses the code');
  }
});

test('code zero requires a usable stream; vouchers are booleans, not exported values', () => {
  for (const data of [{}, {v_voucher: secret}, {dash:{video:[{}]}}, {dash:{video:[{baseUrl:''}]}}]) {
    const state = describePlayResponse({code:0,data});
    assert.equal(state.status,'fail'); assert.equal(state.hasStream,false);
    assert.equal(state.reason, data.v_voucher ? 'verification_required' : 'no_stream');
    assert.ok(!JSON.stringify(state).includes(secret));
  }
  for (const data of [{dash:{video:[{baseUrl:mediaUrl}]}}, {dash:{video:[{base_url:mediaUrl}]}}, {durl:[{url:mediaUrl}]}]) {
    for (const wrapper of ['data','result']) {
      const state = describePlayResponse({code:0,[wrapper]:data});
      assert.equal(state.status,'ok'); assert.equal(state.hasStream,true);
      assert.ok(!JSON.stringify(state).includes('private'));
    }
  }
  assert.equal(describePlayResponse({code:0,data:{dash:{video:'not-an-array'}}}).status,'fail');
  assert.equal(describePlayResponse(null).reason,'invalid_response');
  assert.equal(describePlayResponse({code:0.1,data:{durl:[{url:mediaUrl}]}}).reason,'invalid_response');
});

test('allowlist removes all free-form fields, including known-looking keys in raw errors', () => {
  const input = {...base, account:secret, ip:secret, cookies:secret, deviceId:secret, url:mediaUrl,
    checks:[{stage:'api',status:'ok',code:0,detail:secret,uname:secret},{stage:secret,status:'ok'},{stage:'cdn',status:secret,reason:secret,code:secret}],
    startup:{state:'failed',elapsedMs:170,retries:2,hosts:{request:secret},points:{content:secret},stages:{url:{ms:80,count:1,code:-351,hasStream:false,voucher:true,detail:secret,reason:secret},[secret]:{code:0}}},
    errors:[{tag:secret,d:'HTTP 403 '+secret,stack:secret},{code:secret,d:secret}]};
  const report = buildDiagnosticReport(input), text = diagnosticReportText(input);
  assert.deepEqual(report.checks.map(r=>r.stage),['api','cdn']);
  assert.match(text,/startup failed ms=170 retries=2/);
  assert.match(text,/stage url code=-351 hasStream=no voucher=yes ms=80 attempts=1/);
  assert.match(text,/error code=403 reason=http/);
  assert.doesNotMatch(text,/PRIVATE|SESSDATA|signed-secret|192\.168|2001:|BV1|https?:|account|deviceId|cookie|token|uname|host=/);
  assert.match(text,/^[\x20-\x7e\n]*$/);
});

test('malformed types, non-finite values, overlong fields and unexpected versions stay bounded', () => {
  const huge = secret.repeat(10000);
  const text = diagnosticReportText({version:huge,nodeVersion:huge,chromeMajor:Infinity,platform:huge,route:huge,
    checks: DIAGNOSTIC_STAGES.map(stage=>({stage,status:'fail',code:-352,reason:'verification_required',hasStream:false,voucher:true,ms:3600000,retries:9999,attempts:9999,errors:9999,detail:huge})),
    startup:{state:'failed',elapsedMs:3600000,retries:9999,stages:Object.fromEntries(['engine','attach','view','resume','url','probe','load'].map(k=>[k,{ms:3600000,count:9999,errors:9999,retries:9999,code:-352,hasStream:false,voucher:true,reason:'verification_required'}]))},
    errors:Array(1000).fill({d:huge})});
  assert.ok(text.length<=1800); assert.match(text,/truncated=1/); assert.doesNotMatch(text,/PRIVATE|Infinity/);
  assert.deepEqual(buildDiagnosticReport({checks:[{stage:'svc',status:'fail',code:'123',ms:-1,retries:Infinity,attempts:10000,errors:NaN}]}).checks,[{stage:'svc',status:'fail'}]);
  assert.equal(buildDiagnosticReport({version:'192.168.7.18',nodeVersion:mediaUrl,chromeMajor:huge}).version,'?');
});

test('exception categorization exports only safe codes and categories', () => {
  assert.deepEqual(diagnosticError({code:'ECONNRESET',message:secret}),{code:'ECONNRESET',reason:'network'});
  assert.deepEqual(diagnosticError({message:'Upstream timeout '+secret}),{code:null,reason:'timeout'});
  assert.deepEqual(diagnosticError({message:'Failed to fetch '+secret}),{code:null,reason:'network'});
  assert.deepEqual(diagnosticError({code:secret,message:secret}),{code:null,reason:'unknown'});
});

test('compile-time candidate version is retained without accepting free-form runtime strings', () => {
  const input = {...base,version:'2.4.0 c9-test.1',nodeVersion:'16.20.2 PRIVATE_USER_93'};
  assert.match(diagnosticReportText(input),/^diag=1 app=2.4.0 c9-test.1\n/);
  assert.equal(new URL(diagnosticIssueUrl(input)).searchParams.get('title'),'[diag] v2.4.0 c9-test.1');
  assert.equal(buildDiagnosticReport(input).environment.node,'?');
});

test('startup trace observes API failures without changing playback return values or retrying', async () => {
  let latest, calls=0;
  const trace = createStartupTrace(value=>{latest=value;});
  const response={code:0,data:{v_voucher:secret},message:secret};
  assert.equal(await trace.measure('url',()=>{calls++;return response;}),response);
  assert.equal(calls,1); assert.equal(latest.stages.url.code,0); assert.equal(latest.stages.url.errors,1);
  assert.equal(latest.stages.url.hasStream,false); assert.equal(latest.stages.url.voucher,true);
  assert.doesNotMatch(JSON.stringify(latest),/PRIVATE|cookie|signed-secret/);
  trace.dispose(); const saved=latest;
  await trace.measure('url',()=>({code:-352})); assert.deepEqual(latest,saved);
});

test('control scheduling diagnostics only export bounded numeric samples',()=>{
 const text=diagnosticReportText({...base,controls:{playing:{keys:120,stale:2,coalesced:5,ageMax:301,frameMax:480,frames:40,url:secret},paused:{keys:4,frameMax:16,ageMax:Infinity},[secret]:{keys:1}}});
 assert.match(text,/controls-playing: keys=120 stale=2 coalesced=5 ageMax=301 frameMax=480 frames=40/);
 assert.match(text,/controls-paused: keys=4 frameMax=16/);assert.doesNotMatch(text,/PRIVATE|Infinity|url=/);
});

test('paired scheduling and handler metrics stay numeric and bounded',()=>{
 const text=diagnosticReportText({...base,controls:{playing:{keys:2,timerMax:1200,timers:2,handlerMax:3,frameMax:1400},paused:{timerMax:Infinity,timers:999,handlerMax:-1}}});
 assert.match(text,/timerMax=1200 timers=2 handlerMax=3/);assert.doesNotMatch(text,/Infinity|timers=999|handlerMax=-1/);
});

test('issue 71: a terminal load error reaches the issue body even with zero retry events', async () => {
  let startup;
  const trace = createStartupTrace(value => { startup = value; });
  const failure = { code: 1001, data: [mediaUrl, 403, secret, { Cookie: secret }, 1, mediaUrl] };
  await assert.rejects(trace.measure('load', () => Promise.reject(failure)), err => err === failure);
  trace.fail();
  const body = new URL(diagnosticIssueUrl({ ...base, startup })).searchParams.get('body');
  assert.match(body, /startup failed .*retries=0/);
  assert.match(body, /stage load code=1001 reason=http http=403 request=media/);
  assert.doesNotMatch(body + JSON.stringify(startup), /PRIVATE|192\.168|signed-secret|Cookie|https?:/);
  assert.deepEqual(diagnosticError({code:1001, data:[secret,secret,secret,{},secret]}), {code:1001,reason:'http'});
  assert.deepEqual(diagnosticError({code:1001, data:[secret,502,null,{},0]}), {code:1001,reason:'http',http:502,request:'manifest'});
});

test('login failures and interrupted playback export only bounded evidence', () => {
  const input = {
    ...base,
    login: { stage: 'scanned', reason: 'api_error', code: -352, ms: 4823, qrcode_key: secret, url: mediaUrl },
    playback: { stalls: 2, retries: 1, buffer: 0.34, host: mediaUrl, data: secret },
  };
  const text = diagnosticReportText(input);
  assert.match(text, /login-failure: stage=scanned reason=api_error code=-352 ms=4823/);
  assert.match(text, /playback: stalls=2 retries=1 bufferSec=0.3/);
  assert.equal(new URL(diagnosticIssueUrl(input)).searchParams.get('body'), text);
  assert.doesNotMatch(text + JSON.stringify(buildDiagnosticReport(input)), /PRIVATE|BV1|SESSDATA|https|signed-secret|qrcode_key/);

  const invalid = {
    login: { stage: secret, reason: secret, code: '123', ms: Infinity },
    playback: { stalls: 10000, retries: 0.5, buffer: secret },
  };
  assert.doesNotMatch(diagnosticReportText(invalid), /login-failure|playback:|PRIVATE|123|Infinity/);
  assert.doesNotMatch(diagnosticReportText({ playback: { stalls: 0, retries: 0, buffer: 0 } }), /playback:/);
  const partial = diagnosticReportText({
    login: { stage: 'poll', reason: 'invalid_response', code: 123456789, ms: Infinity },
    playback: { stalls: 1, retries: -1, buffer: Infinity },
  });
  assert.match(partial, /login-failure: stage=poll reason=invalid_response\n/);
  assert.match(partial, /playback: stalls=1$/);
  assert.doesNotMatch(partial, /123456789|Infinity|retries=|bufferSec=/);
});

test('preview and QR share the same rounded failure age at a time boundary', t => {
  let now = 1499;
  t.mock.method(Date, 'now', () => now++);
  const { text, url } = buildDiagnosticFeedback({
    ...base, service: { playback: { lastFailure: { at: 1000, kind: 'wbi' } } },
  });
  assert.match(text, /failure: wbi age=0s/);
  assert.equal(new URL(url).searchParams.get('body'), text);
});

test('slow controls export a fixed action and bounded DASH format, never metadata or arbitrary labels', () => {
  const text = diagnosticReportText({ ...base, controls: {
    playing: { keys: 2, slowMs: 1300, action: 2, qn: 80, w: 1920, h: 960, fps: 30, codec: 7, url: secret },
    paused: { keys: 1, slowMs: 101, action: 3, w: Infinity, h: -1, qn: 888, fps: 1000, codec: secret },
  }});
  assert.match(text, /controls-playing: keys=2 slowMs=1300 action=seek qn=80 w=1920 h=960 fps=30 codec=avc/);
  assert.match(text, /controls-paused: keys=1 slowMs=101 action=shelf(\n|$)/);
  assert.doesNotMatch(text, /PRIVATE|Infinity|url=/);
  const invalid = diagnosticReportText({ ...base, controls: { playing: { slowMs: 130, action: secret, codec: 7 } } });
  assert.doesNotMatch(invalid, /slowMs|action=|PRIVATE|codec=/);
});
