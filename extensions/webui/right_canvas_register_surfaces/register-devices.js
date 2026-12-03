import { store } from "/plugins/device_canvas/webui/store.js";

export default function registerDevices(canvas) {
  canvas.registerSurface({
    id: "devices", title: "Devices", icon: "devices", order: 25,
    image: "/plugins/device_canvas/webui/thumbnail.png",
    modalPath: "/plugins/device_canvas/webui/main.html",
    open() { return store.show(); },
    close() { return store.hide(); },
  });
}
