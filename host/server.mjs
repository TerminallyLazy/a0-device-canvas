// A single-client SSH service for the device hub. All application traffic goes
// through an owner-only Unix socket. No SSH session or shell is implemented.
import ssh2 from 'ssh2';
import { createHmac } from 'node:crypto';
import {deviceSettings} from './settings.mjs';
import http from 'node:http';
import net from 'node:net';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { createInterface } from 'node:readline';
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

process.umask(0o077);
const { values } = parseArgs({ options: {
  'client-key': { type: 'string' }, bind: { type: 'string', default: '127.0.0.1' },
  port: { type: 'string', default: '5094' }, state: { type: 'string' },
  'allow-agent': { type: 'boolean', default: false }, 'pairing-file': { type: 'string' },
}});
let pairingTicket;
if (values['pairing-file']) {
  const config = JSON.parse(await readFile(values['pairing-file'], 'utf8'));
  if (!/^[a-f0-9]{64}$/.test(config.ticket)) throw new Error('Start setup again from Device Canvas.');
  pairingTicket = config.ticket;
  values['client-key'] = config.clientKey;
  values.bind = config.bind;
  values.port = config.port;
  values['allow-agent'] = config.allowAgent === true;
}
const clientKey = ssh2.utils.parseKey(values['client-key'] || '');
if (clientKey instanceof Error || Array.isArray(clientKey) || clientKey.type !== 'ssh-ed25519') {
  throw new Error('Pass the SSH public key from Devices with --client-key.');
}
const root = dirname(fileURLToPath(import.meta.url));
const state = resolve(values.state || join(process.env.XDG_STATE_HOME || join(homedir(), '.local/state'), 'a0-device-canvas'));
await mkdir(state, { recursive: true, mode: 0o700 });
const hostKeyPath = join(state, 'host_ed25519');
if (!existsSync(hostKeyPath)) execFileSync('ssh-keygen', ['-q','-t','ed25519','-N','','-f',hostKeyPath]);
const identity = await readFile(hostKeyPath);
const hostPublic = (await readFile(hostKeyPath + '.pub', 'utf8')).trim().split(' ').slice(0,2).join(' ');
const work = await mkdtemp(join(tmpdir(), 'a0-devices-'));
const apiSocket = join(work, 'hub.sock');
const run = promisify(execFile);
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), process.platform === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk');
const env = { ...process.env, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk,
  EXPO_DEVICE_HUB_STATE_DIR: join(state,'hub'), AGENT_DEVICE_STATE_DIR: join(state,'agent'),
  AGENT_DEVICE_SESSION_IDLE_TIMEOUT_MS: '300000',
  PATH: [join(sdk,'platform-tools'), join(sdk,'emulator'), join(sdk,'cmdline-tools/latest/bin'), process.env.PATH].join(':') };
const allocator = net.createServer();
await new Promise((ok, bad) => allocator.once('error', bad).listen(0, '127.0.0.1', ok));
const hubPort = allocator.address().port;
await new Promise(ok => allocator.close(ok));
const hub = spawn(process.execPath, [join(root,'node_modules/expo-device-hub/dist/server/cli.mjs'),
  '--host','127.0.0.1','--port',String(hubPort),'--require-token','--hide-sidebar','--hide-boot-device',
  ...(process.platform === 'darwin' ? [] : ['--platform','android'])], { env, stdio: ['ignore','pipe','pipe'] });
let stopping = false;
async function stop(code=0) {
  if (stopping) return;
  stopping = true;
  hub.kill();
  await rm(work, { recursive: true, force: true });
  process.exit(code);
}
process.on('SIGTERM', () => stop());
process.on('SIGINT', () => stop());
hub.stderr.resume(); // Native helpers can print private session URLs.
hub.once('exit', () => { if (!stopping) void stop(1); });
const token = await new Promise((ok, bad) => {
  const timer = setTimeout(() => { hub.kill(); bad(new Error('Device hub did not start.')); }, 45000);
  createInterface({input:hub.stdout}).on('line', line => {
    const match = line.match(/\btoken=([\w.~-]+)/);
    if (match) { clearTimeout(timer); ok(match[1]); }
  });
});
const base = 'http://127.0.0.1:' + hubPort;
const auth = { Authorization: 'Bearer ' + token };
const platforms = new Set(['ios','android']);
const nameRx = /^[a-zA-Z0-9_.: -]{1,180}$/;
const appRx = /^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/;
const recentlyOpened = new Map();
let devices = [], warnings = [], listedAt = 0, listing;
async function callHub(path, data, timeout = 200000, method = data ? 'POST' : 'GET') {
  const res = await fetch(base + path, { method, headers: { ...auth,'Content-Type':'application/json' }, body: data && JSON.stringify(data), signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error('Device hub returned HTTP ' + res.status);
  const result = await res.json();
  if (result.ok === false) throw new Error('Device hub could not complete the operation.');
  return result;
}
async function discover() {
  const result = await callHub('/api/devices', undefined, 45000);
  const entries = [...result.simulators, ...result.emulators].filter(d => !d.physical);
  warnings = (result.errors || []).map(e=>e.message).filter(m=>m && !m.includes('CoreSimulator plist')).slice(0,4);
  // Hub builds can omit stopped AVDs when avdmanager is missing.
  if (existsSync(join(sdk,'emulator/emulator'))) {
    const {stdout} = await run(join(sdk,'emulator/emulator'), ['-list-avds'], {env,timeout:10000}).catch(()=>({stdout:''}));
    for (const name of stdout.trim().split(/\r?\n/).filter(n=>nameRx.test(n))) {
      if (!entries.some(d=>d.name === name || d.id === name)) entries.push({id:name,name,platform:'android',version:'Android',booted:false});
    }
  }
  devices = entries.map(({id,name,platform,booted,version})=>({id,name,platform,booted,version}));
  listedAt = Date.now();
}
async function catalog(fresh=false) {
  if (fresh || Date.now()-listedAt>5000) {
    listing ||= discover().finally(()=>{ listing=undefined; });
    await listing;
  }
  return devices;
}
async function target(id, platform) {
  if (!nameRx.test(id) || !platforms.has(platform)) throw new Error('Invalid device.');
  const known = (await catalog()).find(d=>d.id===id && d.platform===platform) || recentlyOpened.get(platform+'/'+id);
  if (!known) throw new Error('Select a simulator from the host list.');
  return known;
}
const openRequests = new Map();
async function openDevice(d) {
  let id = d.id;
  if (!d.booted) {
    const r = await callHub('/api/devices/boot', {id,name:d.name,platform:d.platform});
    id = r.serial || r.id || id;
  }
  if (d.platform==='ios') await callHub('/vendor/serve-sim/grid/api/start',{udid:id});
  const opened = {...d,id,booted:true};
  const ios = d.platform === 'ios';
  const profile = ios ? { maxDimension:0, mjpegQuality:0.96, mjpegFps:30 }
                      : { maxDimension:0, h264Bitrate:16000000, h264Fps:30 };
  const qualityPath = ios ? '/vendor/serve-sim/helper/'+encodeURIComponent(id)+'/stream-settings'
                          : '/vendor/serve-emu/api/stream-settings?device='+encodeURIComponent(id);
  try {
    await callHub(qualityPath, profile, 20000, 'PATCH');
    opened.streamProfile = profile;
  } catch (e) {
    opened.streamNotice = 'Using the host capture defaults. '+e.message;
  }
  recentlyOpened.set(d.platform+'/'+id,opened);
  listedAt=0;
  return opened;
}
async function requestBody(req) {
  let bytes=0; const chunks=[];
  for await (const chunk of req) {
    bytes+=chunk.length;
    if(bytes>8192) throw new Error('Request too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}
function json(res, status, value) {
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
async function agentAction(d, body) {
  if (!values['allow-agent']) throw new Error('Start the host with --allow-agent to enable device automation.');
  if (!/^[a-f0-9]{32}$/.test(body.session || '')) throw new Error('Invalid device session.');
  const args = ['--session','a0-'+body.session,'--platform',d.platform,d.platform==='ios'?'--udid':'--serial',d.id];
  switch(body.action) {
    case 'launch':
      if (!appRx.test(body.app || '')) throw new Error('Enter a bundle or package ID.');
      args.push('open',body.app);
      if (body.url) {
        const url=new URL(body.url);
        if (!['http:','https:','exp:','exps:'].includes(url.protocol) && !url.protocol.startsWith('exp+')) throw new Error('Unsupported development URL.');
        args.push(url.href);
      }
      break;
    case 'swipe':
      if (!Array.isArray(body.points) || body.points.length !== 4 ||
          !body.points.every(n => Number.isInteger(n) && n >= 0 && n <= 16384)) throw new Error('Provide four device coordinates.');
      args.push('swipe', ...body.points.map(String)); break;
    case 'home': args.push('home'); break;
    case 'back':
      if (d.platform !== 'android') throw new Error('Back is an Android navigation action.');
      args.push('back'); break;
    case 'snapshot': args.push('snapshot','-i'); break;
    case 'tap':
      if (!/^@?e\d{1,7}$/.test(body.ref || '')) throw new Error('Use an element reference from snapshot.');
      args.push('press', body.ref.replace(/^@?/,'@')); break;
    case 'text':
      if (typeof body.text!=='string' || body.text.startsWith('-') || body.text.length>1024 || body.text.includes('\0')) throw new Error('Invalid text.');
      args.push('type',body.text); break;
    case 'release': args.push('close'); break;
    case 'rotate':
      if (d.platform!=='android' || !['portrait','landscape-left'].includes(body.orientation)) throw new Error('Invalid Android orientation.');
      args.push('settings','orientation',body.orientation); break;
    default: throw new Error('Unknown device operation.');
  }
  const cli=join(root,'node_modules/agent-device/bin/agent-device.mjs');
  try { const {stdout}=await run(process.execPath,[cli,...args],{env,cwd:work,timeout:150000,maxBuffer:1024*1024}); return stdout.slice(0,48000); }
  catch { throw new Error('Agent-device could not complete '+body.action+'. Check the app, session ownership and device state.'); }
}
const api=http.createServer(async (req,res)=>{
  try {
    const url=new URL(req.url,'http://device.invalid');
    if(req.method==='GET' && url.pathname==='/devices') return json(res,200,{devices:await catalog(true),warnings,agent:!!values['allow-agent']});
    const input=req.method==='POST'?await requestBody(req):Object.fromEntries(url.searchParams);
    const d=await target(input.id,input.platform);
    const q=encodeURIComponent(d.id);
    const vendor=d.platform==='ios'?'/vendor/serve-sim':'/vendor/serve-emu';
    if(req.method==='POST') {
      if(url.pathname==='/open') {
        const key=d.platform+'/'+d.id;
        if(!openRequests.has(key)) openRequests.set(key,openDevice(d).finally(()=>openRequests.delete(key)));
        return json(res,200,{device:await openRequests.get(key)});
      }
      if(url.pathname==='/stop') {
        await callHub(d.platform==='ios'?vendor+'/grid/api/shutdown':'/api/devices/shutdown',d.platform==='ios'?{udid:d.id}:{id:d.id,platform:d.platform});
        recentlyOpened.delete(d.platform+'/'+d.id); listedAt=0; return json(res,200,{});
      }
      if(url.pathname==='/settings') return json(res,200,await deviceSettings(d,input,env));
      if(url.pathname==='/agent') return json(res,200,{output:await agentAction(d,input)});
    }
    if(req.method==='GET' && ['/frames','/screenshot'].includes(url.pathname)) {
      const screen=url.pathname==='/screenshot';
      if(!screen && d.platform!=='ios') throw new Error('Android uses the device socket.');
      const sub=screen?vendor+'/api/screenshot?device='+q:vendor+'/helper/'+q+'/stream.mjpeg';
      const upstream=http.request(base+sub,{method:screen?'POST':'GET',headers:auth},r=>{
        res.writeHead(r.statusCode,{'Content-Type':r.headers['content-type'] || 'application/octet-stream','Cache-Control':'no-store'});r.pipe(res);
      });
      res.once('close',()=>upstream.destroy());
      upstream.on('error',()=>res.destroy());upstream.end();return;
    }
    json(res,404,{error:'Unknown device operation.'});
  } catch(e) { if(!res.headersSent) json(res,400,{error:String(e.message).slice(0,300)}); else res.destroy(); }
});
api.on('upgrade',async(req,client,head)=>{
  try {
    const u=new URL(req.url,'http://device.invalid');
    if(u.pathname!=='/input') return client.destroy();
    const d=await target(u.searchParams.get('id'),u.searchParams.get('platform'));
    const path=(d.platform==='ios'?'/vendor/serve-sim/helper/ws?device=':'/vendor/serve-emu/ws?frame-meta=1&device=')+encodeURIComponent(d.id);
    const remote=http.request(base+path,{headers:{...auth,Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':req.headers['sec-websocket-key']}});
    remote.on('upgrade',(reply,sock,initial)=>{
      client.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+reply.headers['sec-websocket-accept']+'\r\n\r\n');
      if (initial.length) client.write(initial);
      if (head.length) sock.write(head);
      sock.on('error',()=>client.destroy());client.on('error',()=>sock.destroy());
      client.on('close',()=>sock.destroy());sock.on('close',()=>client.destroy());
      client.pipe(sock).pipe(client);
    });
    remote.on('response',()=>client.destroy());remote.on('error',()=>client.destroy());remote.end();
  } catch { client.destroy(); }
});
await new Promise((ok,bad)=>api.once('error',bad).listen(apiSocket,ok));
// The setup command proves which public key to pin. SSH still authenticates both peers.
const agentMode = values['allow-agent'] ? '1' : '0';
const ident = pairingTicket ? 'DeviceCanvas_2 ' + hostPublic.split(' ')[1] + '.' +
  createHmac('sha256', Buffer.from(pairingTicket, 'hex')).update(hostPublic+' '+agentMode).digest('hex') + '.' + agentMode : undefined;
const endpoint=new ssh2.Server({hostKeys:[identity],ident},connection=>{
  connection.on('error',()=>{});
  connection.on('authentication',ctx=>{
    if(ctx.method==='publickey' && ctx.username==='devices' && ctx.key.data.equals(clientKey.getPublicSSH()) &&
       (!ctx.signature || clientKey.verify(ctx.blob,ctx.signature,ctx.hashAlgo)===true)) ctx.accept();
    else ctx.reject(['publickey']);
  }).on('ready',()=>{
    connection.on('tcpip',(accept,reject,info)=>{
      if(info.destIP!=='device-canvas' || info.destPort!==80) return reject();
      const channel=accept(), local=net.connect(apiSocket);
      channel.on('error',()=>local.destroy());local.on('error',()=>channel.destroy());
      channel.on('close',()=>local.destroy());local.on('close',()=>channel.destroy());
      channel.pipe(local).pipe(channel);
    });
  });
});
endpoint.once('error',err=>{
  console.error(err.code === 'EADDRINUSE' ? 'This port is already in use. Close the previous companion window, or choose another port in Device Canvas connection options.' : 'Device SSH listener failed: '+err.code);
  void stop(1);
});
endpoint.listen(Number(values.port),values.bind,()=>console.log('Device host ready on '+values.bind+':'+values.port+'\nHost public key: '+hostPublic));
