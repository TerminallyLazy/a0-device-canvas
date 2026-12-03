import { createStore } from "/js/AlpineStore.js";
import { getCsrfToken } from "/js/api.js";
import { getContext } from "/index.js";
import { openModal } from "/js/modals.js";

let initialProject;

async function request(data) {
  const response = await fetch("/api/plugins/device_canvas/apple_connect", {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": await getCsrfToken() },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error("Could not reach Device Canvas. Check your session and try again.");
  const result = await response.json();
  if (result.error) throw new Error(result.error);
  return result;
}

export const store = createStore("deviceCanvasApple", {
  open(project) {
    initialProject = project;
    return openModal("/plugins/device_canvas/webui/apple-connect.html");
  },
  form() {
    const project = initialProject;
    initialProject = undefined;
    return {
      project, choices: [], configured: false, inherited: false, editing: false, ready: false,
      busy: false, verified: false, error: "", issuer: "", keyId: "", filename: "",
      secure: window.isSecureContext,
      async init() { await this.load(); },
      async load() {
        this.busy = true;
        this.ready = this.verified = false;
        this.error = "";
        this.clearFile();
        try {
          const result = await request({ action: "status", project: this.project, chat: getContext() });
          this.project = result.project;
          this.choices = result.projects;
          this.configured = result.configured;
          this.inherited = result.inherited;
          this.editing = !this.configured;
          this.ready = true;
        } catch (error) { this.error = error.message; }
        finally { this.busy = false; }
      },
      clearFile() {
        this.issuer = this.keyId = this.filename = "";
        if (this.$refs.keyFile) this.$refs.keyFile.value = "";
      },
      selectFile(file) {
        this.error = "";
        this.filename = file?.name || "";
        this.keyId = "";
        if (!file) return;
        if (!/\.p8$/i.test(file.name) || file.size > 8192 || file.size === 0) {
          this.clearFile();
          this.error = "Choose the small .p8 key file you downloaded from Apple.";
          return;
        }
        this.keyId = file.name.match(/^AuthKey_([A-Z0-9]{10})(?:\s*\(\d+\))?\.p8$/i)?.[1].toUpperCase() || "";
      },
      async submit() {
        if (this.busy || !this.ready) return;
        this.busy = true;
        this.error = "";
        this.verified = false;
        try {
          const data = { action: this.editing ? "connect" : "test", project: this.project };
          if (this.editing) {
            if (!this.secure) throw new Error("Open Agent Zero on localhost or HTTPS to connect a private key.");
            const file = this.$refs.keyFile.files[0];
            if (!file) throw new Error("Choose the .p8 private key from Apple.");
            data.issuer = this.issuer.trim();
            data.key_id = this.keyId.trim().toUpperCase();
            data.private_key = await file.text();
          }
          await request(data);
          if (this.editing) this.inherited = false;
          this.clearFile();
          this.configured = this.verified = true;
          this.editing = false;
        } catch (error) { this.error = error.message; }
        finally { this.busy = false; }
      },
    };
  },
});
