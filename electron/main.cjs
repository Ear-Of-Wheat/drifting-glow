const { app, BrowserWindow, Menu } = require('electron');
const path = require('node:path');

// 允许离线桌面版音频在首次交互时正常解锁播放
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function createMainWindow() {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    title: '微光拾遗 · Drifting Glow',
    backgroundColor: '#201c26',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // 支持 F11 全屏切换，Escape 退出全屏时不吞掉游戏内 Esc
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  // 禁止页面打开外部新窗口
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  void win.loadFile(indexPath);
}

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
