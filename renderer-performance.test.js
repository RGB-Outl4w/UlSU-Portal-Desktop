// Run with npx electron renderer-performance.test.js. Only synthetic IPC and a disposable profile.
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const until = async (test) => {
  for (let i = 0; i < 200; i++) { if (await test()) return; await wait(20); }
  throw new Error('Timed out waiting for ' + test);
};
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'ulportal-perf-')));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1200, height: 800, webPreferences: {
    preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, offscreen: true,
  } });
  const wc = win.webContents;
  const run = script => wc.executeJavaScript(script);
  wc.session.webRequest.onBeforeRequest({ urls: ['https://*/*', 'http://*/*'] }, (_, done) => done({ cancel: true }));
  ipcMain.on('prefs-load', event => { event.returnValue = JSON.stringify({ lang: 'en', 'notice-v1': '1' }); });
  ipcMain.on('prefs-save', () => {});
  for (const key of ['theme', 'lang', 'checkUpdate', 'about', 'keep', 'poll']) ipcMain.handle(key, () => ({}));

  const copy = (data, mode) => mode === 'cache' ? { at: 12345, data } : data;
  let hold, files = 0, chats = 0, history = 0, slow = false, releaseFile, releaseChat;
  let savedNames = 0, logoutCalls = 0;
  ipcMain.handle('logout', () => { if (++logoutCalls === 1) throw Error('Fixture cleanup failure'); });
  const list = Array.from({ length: 50 }, (_, index) => ({
    name: 'Chat ' + index, type: 1, id: index + 1, members: [{ id: index + 2, fullname: 'Fixture' }],
    isread: true, messages: [{ id: 1, text: 'Example', timecreated: 1, useridfrom: 2 }],
  }));
  ipcMain.handle('get', async (_, url, mode) => {
    if (url === '/held') await new Promise(resolve => { hold = resolve; });
    if (url === '/offline' && !mode) throw new Error('OFFLINE');
    if (url === '/my/') return copy('<body data-userid="1"></body>', mode);
    if (url.includes('ajax_schedule')) return copy('{"html":""}', mode);
    return copy(mode || 'live', mode);
  });
  ipcMain.handle('ajax', async (_, method, args, mode) => {
    if (method === 'core_message_get_conversations') {
      chats++;
      if (slow && !mode) await new Promise(resolve => { releaseChat = resolve; });
      return copy({ conversations: list }, mode);
    }
    if (method === 'core_message_get_conversation_messages') {
      history++;
      if (slow) await new Promise(resolve => { releaseChat = resolve; });
      return copy({ messages: [{ text: 'Example' }] }, mode);
    }
    if (method.includes('notification_count')) return copy(0, mode);
    if (method.includes('notifications')) return copy({ notifications: [] }, mode);
    if (method.includes('calendar')) return copy({ events: [] }, mode);
    return copy([], mode);
  });
  ipcMain.handle('file', async (_, url) => {
    files++;
    if (url.includes('/held/')) await new Promise(resolve => releaseFile.push(resolve));
    return { type: 'application/octet-stream', bytes: new Uint8Array(256 * 1024) };
  });
  await win.loadFile(path.join(__dirname, 'index.html'));
  await until(() => run("!!cache.today && !$('#refresh').classList.contains('spin')"));
  await run("myUserid=1; cache.courses={courses:[],recent:[]}; document.startViewTransition=undefined; void 0");
  assert.equal(await run(`['<b>hi</b>', 'one &amp; two', 'Привет  мир', 'a\\0b', '😀\\n test', null]
    .every(value => textOf(value) === html(value || '').body.textContent.replace(/\\s+/g,' ').trim())`), true);
  await run("window.held=fromDisk(r=>r.get('/held')); void 0");
  await until(() => hold);
  assert.equal(await run("pget('/live')"), 'live');
  assert.equal(await run("fromDisk(r=>r.ajax('core_message_send_instant_messages', {}))"), null);
  hold();
  assert.deepEqual(await run('held'), { data: 'cache', at: 12345 });
  assert.deepEqual(await run(`(async()=>{const r=makeReads();const value=await r.get('/offline');
    return [value,r.at,!$('#net-banner').hidden]})()`), ['cache', 12345, true]);
  await run(`window.attempt=0;
    views.fixture={ title:'Fixture',load:async (r)=> {
      if(r.disk) return 'copy';
      const n=++attempt;
      if(n===1) await new Promise(resolve=>window.finishOld=resolve);
      return n===1?'old':'fresh'+n;
    },render:x=>msg(x)};
    window.firstView=show('fixture');void 0`);
  await until(() => run("typeof finishOld==='function'"));
  await run("show('fixture',true)");
  await run('finishOld();firstView');
  assert.equal(await run('cache.fixture'), 'fresh2');
  assert.equal(await run(`document.startViewTransition=callback=>{
      window.lateSwap=callback;
      return {ready:Promise.reject(new DOMException('Replaced','AbortError'))};
    };
    swap(msg('cached'));swap(msg('fresh'),true);lateSwap();
    document.startViewTransition=undefined;$('#content').textContent`), 'fresh');
  assert.deepEqual(await run(`(async()=>{
    delete cache.schedule;delete cache.deadlines;
    await fromDisk(views.today.load);
    const warmed=[previews.has(cache.schedule),previews.has(cache.deadlines)];
    await show('deadlines');
    return [...warmed,previews.has(cache.deadlines)];
  })()`), [true,true,false]);
  assert.deepEqual(await run(`(async()=>{
    const original=loadMonth;let resolve;
    loadMonth=()=>new Promise(r=>{resolve=r});
    const d=await views.calendar.load(makeReads());
    const retry=previews.has(d);
    resolve([]);await Promise.resolve();await Promise.resolve();
    loadMonth=original;
    return [retry,d.loading,previews.has(d),previews.has(cache.schedule)];
  })()`), [true,false,false,false]);
  console.log('Scoped cached, live, offline, overlapping view and plain text reads passed');

  await run(`window.query=value=>{$('#pq').value=value;$('#pq').dispatchEvent(new Event('input'))};
    applyStyle('glass');openPalette();query(' a ');`);
  await wait(150);
  assert.equal(chats, 0);
  slow = true;
  await run("query('example')");
  await until(() => releaseChat);
  await run("query('');$('#palette').close()");
  releaseChat();
  releaseChat = null;
  await wait(100);
  assert.equal(history, 1);
  assert.deepEqual(await run('[found.length,items.length,parsedPages.size]'), [0, 0, 0]);
  slow = false;
  await run("openPalette();query('example')");
  await until(() => run("found.length===100 && !!$('#lens-palette')"));
  await wait(360);
  await run(`window.encodes=0;window.originalEncode=HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL=function(...args){encodes++;return originalEncode.apply(this,args)};
    query('unmatched');`);
  await wait(480);
  assert.ok(await run('encodes<=2'));
  assert.equal(await run(`(async()=>{const img=new Image();
    img.src=$('#lens-palette feImage').getAttribute('href');await img.decode();
    return Math.abs(img.height*2-$('#palette').offsetHeight)<=2})()`), true);
  await run("query('example');applyStyle('classic');$('#palette').close()");
  await wait(350);
  assert.equal(await run("!!$('#lens-palette')"), false);
  console.log('Search cancellation, full results, settled Glass lens and cleanup passed');

  await run(`window.sample={sections:[{id:7,name:'Topic',summary:'Description',activities:[
    {type:'page',name:'Example',url:BASE+'/mod/page/view.php?id=1',completion:{done:true}},
    {type:'page',name:'Other',url:BASE+'/mod/page/view.php?id=2'}]}]};
    ui.course.closed=new Set([7]);swap(contentTab(sample),true);void 0`);
  assert.deepEqual(await run("[$('.section summary .pill').textContent,!!$('.acts')]"), ['1/1', false]);
  await run("$('.section summary').click()");
  await until(() => run("!!$('.acts')"));
  assert.deepEqual(await run("[ui.course.closed.has(7),!!$('.study-section-action'),$('.acts').children.length]"), [false, true, 2]);
  await run("$('.section summary').click()");
  await until(() => run("ui.course.closed.has(7)"));
  await run(`swap(contentTab(sample),true);const input=search('Search',ui.course);
    input.value='Example';input.dispatchEvent(new Event('input'))`);
  assert.deepEqual(await run("[$('.section').open,...Array.from(document.querySelectorAll('.act'),x=>x.hidden)]"), [false,false,true]);
  await run("$('.section summary').click()");
  await wait(80);
  assert.equal(await run("document.querySelectorAll('.acts').length"),1);
  console.log('Lazy sections, counters, study action and filtering passed');

  await run(`window.oldRead=Storage.prototype.getItem; window.readsCount=0;
    Storage.prototype.getItem=function(key){if(key.startsWith('chat-')) readsCount++;return oldRead.call(this,key)};
    cache.messages={uid:1, conversations:${JSON.stringify(list)}};show('messages')`);
  assert.ok(await run('readsCount <= 4'));
  chats = 0;
  await run("Object.defineProperty(document,'hidden',{value:true,configurable:true});void 0");
  wc.send('unread', { messages: 7, notifications: 1 });
  await until(() => run("document.querySelector('#nav [data-view=messages] .count')?.textContent==='7'"));
  assert.equal(chats,0);
  await run('delete document.hidden');
  slow = true;
  await run('window.runs=Promise.all([chatLive.refresh(),chatLive.refresh(),chatLive.refresh()]);void 0');
  await until(() => releaseChat);
  assert.equal(chats,1);
  await run("show('courses')");
  releaseChat();
  await run('runs');
  assert.equal(await run('chatLive'),null);
  slow = false;
  await run(`window.pulls=0;window.originalRemote=readRemote;readRemote=async()=>{pulls++;
    if(pulls===1)await new Promise(r=>window.finishPull=r);return null};
    window.pulling=syncNow();syncNow();syncNow(true);syncNow(true);void 0`);
  await until(() => run("typeof finishPull==='function'"));
  await run('finishPull();pulling');
  await until(() => run('!syncing'));
  assert.equal(await run('pulls'),2);
  await run('readRemote=originalRemote; void 0');
  console.log('Chat snapshot, hidden badge, navigation cleanup, merged refresh and trailing sync passed');

  await run(`window.image=n=>BASE+'/pluginfile.php/'+n;window.revoked=[];
    window.revoke=URL.revokeObjectURL;URL.revokeObjectURL=src=>{revoked.push(src);revoke(src)};
    swap(portalImg(image(0)),true);Promise.all(Array.from({length:48},(_,i)=>loadImg(image(i))))`);
  await until(() => run('imgCache.size===32'));
  assert.equal(files,48);
  assert.equal(await run("revoked.includes($('#content img').src)"),false);
  assert.equal(await run('imgBytes'),8*1024*1024);
  releaseFile=[];
  await run(`window.pending=Promise.allSettled(Array.from({length:40},(_,i)=>loadImg(image('held/'+i))));void 0`);
  await until(() => releaseFile.length===4);
  slow = true;
  releaseChat = null;
  ipcMain.removeHandler('keep');
  ipcMain.handle('keep', (_, key, data) => { if (data && key.startsWith('files ')) savedNames++; });
  await run(`ui.svc.path='/sample/';ui.svc.fs={gen:filesGen};window.realList=listFiles;
    listFiles=()=>new Promise(resolve=>window.finishList=resolve);
    filesTab();void 0`);
  await run("openPalette();query('example')");
  await until(() => releaseChat);
  await run("forgetUser();finishList([{type:'file',filename:'Fixture'}]);listFiles=realList;void 0");
  releaseChat();
  releaseFile.forEach(fn=>fn());
  await run('pending.then(()=>0)');
  await wait(120);
  assert.equal(files,52);
  assert.equal(savedNames,0);
  assert.equal(await run('ui.svc.path'),'/');
  assert.deepEqual(await run('[imgCache.size,imgBytes,imgActive,revoked.length,found.length,parsedPages.size,items.length,appErrors.length]'),[0,0,0,48,0,0,0,0]);
  await run('loadImg(image(0))');
  assert.equal(files,53);
  console.log('Visible images, memory limits, logout queue cancellation and fresh refetch passed');
  await run("tools([msg('fixture')]);logout()");
  assert.equal(await run("$('#tools').childElementCount"),0);
  assert.equal(logoutCalls,1);
  await run("$('#content .state .btn').click()");
  await until(() => logoutCalls === 2);
  console.log('Logout failure clears controls and permits explicit retry');
  win.destroy();
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
