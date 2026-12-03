// Keep the live stage, Alpine listeners and WebGL context when the v3 shell closes.
const GAP = 12;
const HEADER = 28;
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
const storageKey = chat => "device-canvas-mini:" + chat;

export function previewPreference(chat) {
  if (!chat) return {};
  try { return JSON.parse(sessionStorage.getItem(storageKey(chat))) || {}; }
  catch { return {}; }
}

export function rememberPreview(chat, changes) {
  if (!chat) return;
  try {
    sessionStorage.setItem(storageKey(chat), JSON.stringify({...previewPreference(chat), ...changes}));
  } catch { /* Private or full storage still allows a preview for this page. */ }
}

export class FloatingPreview {
  mount(stage, chat, aspect) {
    if (this.host || !stage?.parentNode) return false;
    this.chat = chat;
    this.aspect = aspect;
    this.position = previewPreference(chat).position || {};
    this.host = document.createElement("section");
    this.host.className = "device-canvas dc-mini";
    this.host.setAttribute("aria-label", "Floating device preview");
    this.anchor = document.createComment("Device viewer returns here");
    this.stage = stage;
    Alpine.mutateDom(() => {
      stage.before(this.anchor);
      document.body.append(this.host);
      this.host.append(stage);
    });
    this.layout();
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(document.documentElement);
    const input = document.querySelector("#chat-input-container");
    if (input) this.resize.observe(input);
    this.handleResize = () => this.layout();
    window.addEventListener("resize", this.handleResize);
    return true;
  }

  restore() {
    if (!this.host) return;
    this.finish();
    this.resize.disconnect();
    window.removeEventListener("resize", this.handleResize);
    Alpine.mutateDom(() => {
      if (this.anchor.isConnected) this.anchor.replaceWith(this.stage);
      else Alpine.destroyTree(this.stage);
      this.host.remove();
    });
    this.host = this.stage = this.anchor = null;
  }

  layout(aspect = this.aspect) {
    if (!this.host) return;
    this.aspect = aspect > 0 && Number.isFinite(aspect) ? aspect : 0.5;
    const maxW = Math.max(1, innerWidth - GAP * 2);
    const maxH = Math.max(1, innerHeight - GAP * 2 - HEADER);
    const maxWidth = Math.min(maxW, maxH * this.aspect);
    const initialWidth = Math.min(320, 350 * this.aspect);
    const width = clamp(this.position.width || initialWidth, Math.min(128, maxWidth), maxWidth);
    const height = width / this.aspect + HEADER;
    const right = innerWidth - GAP - width;
    const bottom = innerHeight - GAP - height;
    const composer = document.querySelector("#chat-input-container")?.getBoundingClientRect();
    const initialTop = composer?.height && composer.right >= right
      ? Math.min(bottom, composer.top - GAP - height) : bottom;
    this.box = {
      width, height,
      left:clamp(this.position.left ?? right, GAP, right),
      top:clamp(this.position.top ?? initialTop, GAP, bottom),
    };
    for (const [key, value] of Object.entries(this.box)) this.host.style[key] = value + "px";
  }

  start(event, direction = "") {
    if (!this.host || this.drag || event.button !== 0 || !event.isPrimary) return;
    const handle = event.currentTarget;
    event.preventDefault();
    handle.focus({preventScroll:true});
    this.drag = {handle, direction, pointer:event.pointerId, x:event.clientX, y:event.clientY, box:{...this.box}};
    handle.setPointerCapture(event.pointerId);
    this.host.classList.add("is-moving");
  }

  move(event) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    const {box, direction} = drag;
    if (!direction) {
      this.position = {width:box.width, left:box.left + dx, top:box.top + dy};
    } else {
      const left = direction.includes("w"), top = direction.includes("n");
      const changeX = left ? -dx : dx, changeY = (top ? -dy : dy) * this.aspect;
      const availableW = left ? box.left + box.width - GAP : innerWidth - GAP - box.left;
      const availableH = top ? box.top + box.height - GAP : innerHeight - GAP - box.top;
      const max = Math.min(availableW, (availableH - HEADER) * this.aspect);
      const width = clamp(box.width + (Math.abs(changeX) > Math.abs(changeY) ? changeX : changeY), Math.min(128, max), max);
      this.position = {
        width, left:left ? box.left + box.width - width : box.left,
        top:top ? box.top + box.height - (width / this.aspect + HEADER) : box.top,
      };
    }
    this.layout();
  }

  finish(event) {
    const drag = this.drag;
    if (!drag || (event && event.pointerId !== drag.pointer)) return;
    this.drag = null;
    if (drag.handle.hasPointerCapture(drag.pointer)) drag.handle.releasePointerCapture(drag.pointer);
    this.host.classList.remove("is-moving");
    this.position = {left:this.box.left, top:this.box.top, width:this.box.width};
    rememberPreview(this.chat, {position:this.position});
  }

  key(event, resize = false) {
    const step = event.shiftKey ? 32 : 8;
    const delta = {ArrowLeft:[-step,0], ArrowRight:[step,0], ArrowUp:[0,-step], ArrowDown:[0,step]}[event.key];
    if (!delta || !this.host) return;
    event.preventDefault();
    const {width,left,top} = this.box;
    this.position = resize ? {left,top,width:width + (delta[0] || delta[1] * this.aspect)}
                           : {width,left:left + delta[0],top:top + delta[1]};
    this.layout();
    this.position = {width:this.box.width,left:this.box.left,top:this.box.top};
    rememberPreview(this.chat, {position:this.position});
  }
}
