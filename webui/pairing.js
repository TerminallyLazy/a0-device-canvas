import {getCsrfToken} from "/js/api.js";
import {getContext} from "/index.js";

let attempt;

async function request(action, data) {
  const response = await fetch("/api/plugins/device_canvas/devices", {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: {"Content-Type": "application/json", "X-CSRF-Token": await getCsrfToken()},
    body: JSON.stringify({action, chat:getContext(), ...data}),
  });
  if (!response.ok) throw Error("Could not reach Agent Zero. Reload the page and try again.");
  const result = await response.json();
  if (result.error) throw Error(result.error);
  return result;
}

export function stopWaiting(store) {
  if (attempt) clearTimeout(attempt.timer);
  attempt = null;
  store.pairPhase = store.setupCommand = "";
}

async function observe(store, active, repeat) {
  if (attempt !== active) return;
  try {
    const result = await request("discover", active.target);
    if (attempt !== active) return;
    if (result.state === "ready" && (!repeat || result.agent === active.allowAgent)) {
      store.pairPhase = "connecting";
      const profile = {...active.target, host_key:result.host_key};
      if (repeat) profile.agent_preference = active.allowAgent;
      await store.pair(profile);
      if (attempt === active) stopWaiting(store);
    } else if (!repeat) {
      stopWaiting(store);
    } else {
      store.pairPhase = result.state === "other" ? "other" : "waiting";
      if (Date.now() >= active.deadline) throw Error("The connection timed out. Check the host address under Connection options and try again.");
      active.timer = setTimeout(() => observe(store, active, true), 2500);
    }
  } catch (error) {
    if (attempt !== active) return;
    stopWaiting(store);
    if (repeat) store.pairIssue = error.message;
  }
}

export async function startPairing(store, mode) {
  stopWaiting(store);
  const target={host:store.host.trim(), port:Number(store.port)};
  const active={target, allowAgent:store.enableHostAgent, deadline:Date.now()+15*60*1000};
  attempt=active;
  store.pairIssue="";
  if (mode==="detect") return observe(store,active,false);
  store.pairPhase=mode==="connector" ? "starting" : "preparing";
  const args={...target, bind:store.listenAddress, allow_agent:store.enableHostAgent};
  try {
    if (mode==="connector") {
      await request("start_companion",{...args,connector:store.connector.id});
    } else {
      const command=request("setup_command",args).then(({token,sha256})=>{
        if (!/^[A-Za-z0-9_-]{32}$/.test(token) || !/^[a-f0-9]{64}$/.test(sha256)) throw Error("Could not prepare the setup command.");
        const download="curl -fsS -d "+token+" '"+location.origin+"/api/plugins/device_canvas/companion_setup'";
        if (window.isSecureContext) return download+" | sh";
        // Pin the exact installer on HTTP LAN deployments before passing it to the shell.
        return "(t=$(mktemp) && trap 'rm -f \"$t\"' EXIT && "+download+" -o \"$t\" && "+
          `(if command -v sha256sum >/dev/null; then sha256sum "$t"; else shasum -a 256 "$t"; fi) | awk '{print $1}' | grep -qx ${sha256} && sh "$t")`;
      });
      // Safari needs the clipboard operation to start in the button's user gesture.
      let copied=false;
      if (navigator.clipboard?.write && window.ClipboardItem) {
        try {
          const blob=command.then(text=>new Blob([text],{type:"text/plain"}));
          await navigator.clipboard.write([new ClipboardItem({"text/plain":blob})]);
          copied=true;
        } catch { /* The selectable command remains available below. */ }
      }
      const text=await command;
      if (attempt!==active)return;
      store.setupCommand=text;
      store.showCommand=!copied;
    }
    if (attempt!==active)return;
    store.pairPhase="waiting";
    void observe(store,active,true);
  } catch (error) {
    if (attempt!==active)return;
    stopWaiting(store);
    store.pairIssue=error.message;
  }
}
