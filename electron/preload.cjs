"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  isElectron: true,
  update: {
    get: () => ipcRenderer.invoke("update:get"),
    check: () => ipcRenderer.invoke("update:check"),
    install: () => ipcRenderer.invoke("update:install"),
    onStatus: (cb) => {
      const handler = (_event, payload) => cb(payload);
      ipcRenderer.on("update-status", handler);
      return () => ipcRenderer.removeListener("update-status", handler);
    },
  },
});
