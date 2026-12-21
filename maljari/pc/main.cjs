const {app,BrowserWindow}=require('electron');const path=require('path');
let win;function create(){win=new BrowserWindow({width:1180,height:820,webPreferences:{contextIsolation:true}});win.loadFile(path.join(__dirname,'../web/index.html'))}
app.whenReady().then(create);app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)create()});
