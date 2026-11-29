// Preload of the host page (toolbar, login banner, scroll bar). Runs sandboxed.
import { contextBridge, ipcRenderer } from 'electron';

const api: XDeckHostApi = {
  onState(callback) {
    ipcRenderer.on('xdeck:host-state', (_event, state: XDeckIpc.HostState) => {
      callback(state);
    });
  },
  onScrollBy(callback) {
    ipcRenderer.on('xdeck:host-scroll-by', (_event, deltaX: number) => {
      callback(deltaX);
    });
  },
  onFocusColumn(callback) {
    ipcRenderer.on('xdeck:host-focus-column', (_event, id: number, flash: boolean | undefined) => {
      callback(id, flash !== false);
    });
  },
  send(action) {
    ipcRenderer.send('xdeck:host-action', action);
  },
  reportLayout(layout) {
    ipcRenderer.send('xdeck:host-layout', layout);
  },
  reportDragFrame(frame) {
    ipcRenderer.send('xdeck:host-drag-frame', frame);
  },
};

contextBridge.exposeInMainWorld('xdeckHost', api);
