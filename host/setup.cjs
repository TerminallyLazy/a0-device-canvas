// Embedded in the setup command by Agent Zero. Only the released companion files are installed.
const {spawn, spawnSync} = require('node:child_process');
const {createHash, createHmac} = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function inspectPort(config) {
  return new Promise(resolve => {
    const socket = net.createConnection({host: config.bind, port: config.port});
    let data = '';
    function finish(value) { socket.destroy(); resolve(value); }
    socket.setTimeout(1200, () => finish('occupied'));
    socket.on('error', () => finish('free'));
    socket.on('end', () => finish('occupied'));
    socket.on('data', chunk => {
      data += chunk.toString('ascii');
      if (!data.includes('\n') && data.length < 256) return;
      const match = /^SSH-2\.0-DeviceCanvas_1 ([A-Za-z0-9+/]{68})\.([a-f0-9]{64})\r?\n/.exec(data);
      if (!match) return finish('occupied');
      const proof = createHmac('sha256', Buffer.from(config.ticket, 'hex')).update('ssh-ed25519 '+match[1]).digest('hex');
      finish(proof === match[2] ? 'paired' : 'occupied');
    });
  });
}

async function install(encoded) {
  process.umask(0o077);
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) throw Error('Install Node.js 22.12 or later from https://nodejs.org, then try again.');
  if (!['darwin','linux'].includes(process.platform)) throw Error('Run setup on the Mac or Linux computer that hosts your devices.');
  const {files, config} = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')));
  const occupied = await inspectPort(config);
  if (occupied === 'paired') { console.log('Device Canvas is already running. Return to Devices.'); return; }
  if (occupied === 'occupied') throw Error('Another service is using this port. Reconnect to the saved host or choose another port in Connection options.');
  const id = createHash('sha256').update(config.clientKey).digest('hex').slice(0,16);
  const root = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'agent-zero/device-canvas', id+'-'+config.port);
  const revision = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0,16);
  const program = path.join(root, revision);
  fs.mkdirSync(root, {recursive:true, mode:0o700});
  if (!fs.existsSync(program)) {
    const stage = fs.mkdtempSync(path.join(root, 'install-'));
    try {
      for (const name of ['server.mjs','settings.mjs','package.json','package-lock.json'])
        fs.writeFileSync(path.join(stage,name), files[name]);
      console.log('Installing the Device Canvas companion…');
      const npm = spawnSync('npm', ['ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'], {cwd:stage, stdio:'inherit'});
      if (npm.status !== 0) throw Error('Could not install dependencies. Check npm and the network connection, then try again.');
      try { fs.renameSync(stage,program); } catch (error) { if (!fs.existsSync(program)) throw error; }
    } finally { fs.rmSync(stage,{recursive:true,force:true}); }
  }
  const configFile = path.join(root,'pairing.json');
  const temp = configFile+'.'+process.pid;
  fs.writeFileSync(temp,JSON.stringify(config),{mode:0o600});fs.renameSync(temp,configFile);
  const logPath = path.join(root,'companion.log');
  const log = fs.openSync(logPath,'a',0o600);
  const child = spawn(process.execPath,[path.join(program,'server.mjs'),'--pairing-file',configFile],{
    cwd:program,detached:true,stdio:['ignore',log,log],
  });
  fs.closeSync(log);
  let exited = false;
  child.on('exit',()=>{exited=true;});
  child.unref();
  for (let i=0;i<100;i++) {
    if (await inspectPort(config) === 'paired') {
      console.log('Device Canvas is running. You can close Terminal and return to Devices.');
      console.log('To stop this process: kill '+child.pid);
      return;
    }
    if (exited) break;
    await delay(500);
  }
  throw Error('The companion did not start. See '+logPath);
}
