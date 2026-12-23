// Node.js er safe file-system function ekhane thakbe.
const { app, ipcMain, shell } = require('electron'); // Electron theke OS access nei
const { spawn } = require('node:child_process'); // Calculator app launch korar jonno
const fs = require('node:fs/promises'); // File/folder create korar jonno
const path = require('node:path'); // Safe file path bananor jonno

// User kon folder bolle kon real folder use hobe.
const FOLDERS = { desktop: 'desktop', downloads: 'downloads', documents: 'documents', home: 'home' };

// IPC request ta Siya'r trusted window theke esheche kina check.
function checkTrustedWindow(event, isTrustedAppUrl) {
  const frameUrl = event.senderFrame?.url || ''; // Request pathano window er URL
  if (event.senderFrame !== event.sender.mainFrame) throw new Error('Only the main Siya window can run desktop tasks.');
  if (!isTrustedAppUrl(frameUrl)) throw new Error('Untrusted window: desktop action blocked.');
}

// File/folder name e path ba dangerous character thakte parbe na.
function checkName(name, pattern, label) {
  if (typeof name !== 'string' || !pattern.test(name) || name.includes('..')) {
    throw new Error('Invalid ' + label + '. Please use a simple name.');
  }
}

// OS theke Desktop folder path ber kori.
function getDesktopPath() {
  return app.getPath('desktop');
}

// Default file manager diye allowlisted folder open kori.
async function openFolder(folderName) {
  const key = String(folderName || '').toLowerCase(); // Folder name lowercase
  const electronPath = FOLDERS[key]; // Allowlist theke folder choose
  if (!electronPath) throw new Error('Only Desktop, Downloads, Documents and Home folders are allowed.');
  const folderPath = app.getPath(electronPath); // OS theke folder path
  const openError = await shell.openPath(folderPath); // Default file manager open
  if (openError) throw new Error('Could not open folder: ' + openError); // OS error janai
  return { success: true, message: key + ' folder opened.' };
}

// Text file create kore default text editor e open kori.
async function createTextFile(filename, content) {
  checkName(filename, /^[a-zA-Z0-9][a-zA-Z0-9 _().-]{0,70}\.txt$/i, 'file name'); // Safe .txt name
  if (typeof content !== 'string' || content.length > 100000) throw new Error('Text content is too long or invalid.');
  const filePath = path.join(getDesktopPath(), filename); // Desktop er vitore file path
  await fs.writeFile(filePath, content, { encoding: 'utf8', flag: 'wx' }); // Existing file overwrite hobe na
  const openError = await shell.openPath(filePath); // Default text editor e file open
  if (openError) return { success: true, message: 'File created, but no text editor could open it: ' + openError };
  return { success: true, message: filename + ' created and opened in your text editor.' };
}

// Desktop e folder create kore File Manager e open kori.
async function createFolder(folderName) {
  checkName(folderName, /^[a-zA-Z0-9][a-zA-Z0-9 _().-]{0,49}$/, 'folder name'); // Safe folder name
  const folderPath = path.join(getDesktopPath(), folderName); // Desktop er vitore folder path
  await fs.mkdir(folderPath); // Folder create; age thakle error dibe
  const openError = await shell.openPath(folderPath); // File Manager e folder open
  if (openError) throw new Error('Folder created, but could not open it: ' + openError);
  return { success: true, message: folderName + ' folder created and opened.' };
}

// Website sudhu HTTP/HTTPS diye default browser e open hobe.
async function openWebsite(address) {
  if (typeof address !== 'string' || !address.trim()) throw new Error('Please provide a website address.');
  let url; // Valid URL rakhar variable
  try {
    url = new URL(address.startsWith('http') ? address : 'https://' + address); // URL parse
  } catch {
    throw new Error('That website address is not valid.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP and HTTPS websites are allowed.');
  await shell.openExternal(url.toString()); // Default browser open
  return { success: true, message: 'Opened ' + url.hostname + ' in your browser.' };
}

// Calculator sudhu fixed application name diye launch hoy; kono shell command execute hoy na.
function openCalculator() {
  if (process.platform !== 'linux') throw new Error('Calculator launch is currently configured for Linux.');
  const apps = ['gnome-calculator', 'kcalc', 'galculator', 'xcalc']; // Known calculator app list
  return new Promise((resolve, reject) => {
    let index = 0; // Ekhon kon app try korbo
    const tryNext = () => {
      if (index >= apps.length) {
        reject(new Error('Calculator app was not found. Install GNOME Calculator or another supported calculator.'));
        return;
      }
      const child = spawn(apps[index++], [], { detached: true, stdio: 'ignore' }); // Allowlisted app launch
      child.once('error', tryNext); // App install na thakle porer ta try
      child.once('spawn', () => {
        child.unref(); // Siya close holeo calculator cholbe
        resolve({ success: true, message: 'Calculator opened.' });
      });
    };
    tryNext(); // Prothom calculator try
  });
}

// Shob desktop task ekta safe IPC channel diye receive kori.
function registerDesktopTasks(isTrustedAppUrl) {
  ipcMain.handle('siya:desktop-task', async (event, command) => {
    checkTrustedWindow(event, isTrustedAppUrl); // Trusted Siya window chara allow na
    if (!command || typeof command !== 'object') throw new Error('Invalid desktop task.');
    switch (command.type) {
      case 'open_folder': return openFolder(command.folder); // Folder open
      case 'create_text_file': return createTextFile(command.filename, command.content); // File create + open
      case 'create_folder': return createFolder(command.name); // Folder create + open
      case 'open_website': return openWebsite(command.url); // Browser open
      case 'open_calculator': return openCalculator(); // Calculator open
      default: throw new Error('This desktop task is not supported.'); // Unknown task block
    }
  });
}

module.exports = registerDesktopTasks; // Main process e use korbo
