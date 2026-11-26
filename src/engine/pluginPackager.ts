import JSZip from 'jszip';
import { KeyframeTracks, ShaderParams, TimelineState } from '../types/shader';
import { ASCII_FRAGMENT_SRC } from './webglAsciiEngine';

export interface PackageFileEntry {
  path: string;
  label: string;
  language: string;
  description: string;
  content: string;
}

/**
 * Generates the complete Windows-only Electron + Adobe After Effects Plugin bundle files
 * reflecting the user's active shader settings, custom character map, and timeline keyframes.
 */
export function generatePluginBundleFiles(
  params: ShaderParams,
  keyframes: KeyframeTracks,
  timeline: TimelineState
): PackageFileEntry[] {
  const effectiveFont =
    params.fontFamily === 'monospace'
      ? params.customFontFamily || 'Consolas'
      : params.fontFamily.replace(/"/g, '').split(',')[0].trim();

  const packageJson = JSON.stringify(
    {
      name: 'glyphdither-ae-win',
      version: '1.0.0',
      description: 'Hardware-accelerated ASCII dithering plugin & Electron companion for Adobe After Effects (Windows x64).',
      main: 'electron/main.js',
      scripts: {
        start: 'electron .',
        'dist:win': 'electron-builder --win --x64',
      },
      dependencies: {
        'electron-store': '^8.2.0',
      },
      devDependencies: {
        electron: '^33.2.0',
        'electron-builder': '^25.1.8',
      },
      build: {
        appId: 'com.glyphdither.aftereffects.win',
        productName: 'GlyphDither for After Effects',
        win: {
          target: [{ target: 'nsis', arch: ['x64'] }],
          requestedExecutionLevel: 'asInvoker',
        },
        nsis: {
          oneClick: false,
          allowToChangeInstallationDirectory: true,
        },
        files: ['electron/**/*', 'dist/**/*', 'after-effects/**/*', 'shader/**/*', 'presets/**/*'],
      },
    },
    null,
    2
  );

  const electronMainJs = `/**
 * GlyphDither — Windows-Only Hardware-Accelerated Electron Host for Adobe After Effects
 * Optimized for minimal memory overhead and Direct3D11 / ANGLE GPU shader execution.
 */
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const fs = require('fs');

// Enforce Windows-only target
if (process.platform !== 'win32') {
  console.warn('GlyphDither Electron runtime is optimized exclusively for Windows x64.');
}

// Enable hardware-accelerated WebGL2 & zero-copy GPU rasterization on Windows (D3D11)
app.commandLine.appendSwitch('use-angle', 'd3d11');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#0A0B0E',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#111318',
      symbolColor: '#E6E8EE',
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      webgl: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
}

// Locate installed Adobe After Effects executable on Windows
function findAfterEffectsExe() {
  const programFiles = process.env['ProgramFiles'] || 'C:\\\\Program Files';
  const adobeDir = path.join(programFiles, 'Adobe');
  if (!fs.existsSync(adobeDir)) return null;

  const dirs = fs
    .readdirSync(adobeDir)
    .filter((d) => d.startsWith('Adobe After Effects'))
    .sort()
    .reverse();

  for (const dir of dirs) {
    const candidate = path.join(adobeDir, dir, 'Support Files', 'AfterFX.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

ipcMain.handle('ae:apply-script', async (_event, jsxSource) => {
  const aeExe = findAfterEffectsExe();
  if (!aeExe) {
    return { ok: false, error: 'Adobe After Effects installation not found in Program Files.' };
  }
  const tempScript = path.join(app.getPath('temp'), 'GlyphDither_Sync.jsx');
  fs.writeFileSync(tempScript, jsxSource, 'utf8');

  return new Promise((resolve) => {
    execFile(aeExe, ['-r', tempScript], (err) => {
      if (err) resolve({ ok: false, error: err.message });
      else resolve({ ok: true, scriptPath: tempScript });
    });
  });
});

ipcMain.handle('ae:select-output', async () => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export High-Resolution ASCII Video',
    defaultPath: 'GlyphDither_Render_4K.webm',
    filters: [
      { name: 'High-Res Video (WebM/VP9)', extensions: ['webm'] },
      { name: 'MP4 Video', extensions: ['mp4'] },
    ],
  });
  return result.canceled ? null : result.filePath;
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
`;

  const electronPreloadJs = `const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('glyphDitherWin', {
  platform: 'win32',
  applyToAfterEffects: (jsxSource) => ipcRenderer.invoke('ae:apply-script', jsxSource),
  chooseOutputFile: () => ipcRenderer.invoke('ae:select-output'),
});
`;

  const aeExtendScript = `/**
 * GlyphDither — Adobe After Effects ExtendScript Bridge (.jsx)
 * Applies your exact ASCII typography dithering rig, Slider Controls,
 * custom character map, brightness threshold, and timeline keyframes
 * directly onto the active composition in Adobe After Effects.
 */
(function buildGlyphDitherRig() {
  app.beginUndoGroup("Apply GlyphDither ASCII Shader");

  var comp = app.project.activeItem;
  if (!(comp && comp instanceof CompItem)) {
    comp = app.project.items.addComp("GlyphDither_ASCII_Comp", 1920, 1080, 1.0, ${timeline.duration.toFixed(2)}, ${timeline.fps});
  }

  // Create controller null layer with live expression sliders
  var ctrl = comp.layers.addNull();
  ctrl.name = "GlyphDither_Controls";
  ctrl.label = 10;

  function addSlider(name, val) {
    var fx = ctrl.Effects.addProperty("ADBE Slider Control");
    fx.name = name;
    fx.property("Slider").setValue(val);
    return fx.property("Slider");
  }

  var pDensity = addSlider("Character Density", ${params.density});
  var pThreshLow = addSlider("Black Threshold", ${Number(params.thresholdLow.toFixed(3))});
  var pThreshHigh = addSlider("White Threshold", ${Number(params.thresholdHigh.toFixed(3))});
  var pContrast = addSlider("Contrast", ${Number(params.contrast.toFixed(3))});
  var pDither = addSlider("Dither Strength", ${Number(params.ditherStrength.toFixed(3))});
  var pBlend = addSlider("Frame Blend", ${Number(params.frameBlendAmount.toFixed(3))});
  var pSourceMix = addSlider("Source Mix", ${Number(params.sourceMix.toFixed(3))});

  // Inject exported timeline keyframes from GlyphDither Studio
  var keyframeData = ${JSON.stringify(keyframes, null, 2)};
  var propMap = {
    density: pDensity,
    thresholdLow: pThreshLow,
    thresholdHigh: pThreshHigh,
    contrast: pContrast,
    ditherStrength: pDither,
    frameBlendAmount: pBlend,
    sourceMix: pSourceMix
  };

  for (var k in keyframeData) {
    if (keyframeData.hasOwnProperty(k) && propMap[k] && keyframeData[k].length > 0) {
      var list = keyframeData[k];
      for (var i = 0; i < list.length; i++) {
        propMap[k].setValueAtTime(list[i].time, list[i].value);
      }
    }
  }

  // Add native AE Text Layer driven by sampleImage() luminance + ordered Bayer dithering
  var asciiLayer = comp.layers.addText("GlyphDither ASCII");
  asciiLayer.name = "GlyphDither_ASCII_Output";

  var textProp = asciiLayer.property("Source Text");
  var textDoc = textProp.value;
  textDoc.font = "${effectiveFont}";
  textDoc.fontSize = Math.max(8, Math.round(comp.width / ${Math.max(24, params.density)}));
  textDoc.fillColor = [${hexToAeRgb(params.fgColor)}];
  textDoc.justification = ParagraphJustification.LEFT_JUSTIFY;
  textProp.setValue(textDoc);

  // Enable native AE Frame Blending when Frame Blend > 0
  if (${params.frameBlendAmount > 0.01 ? 'true' : 'false'}) {
    comp.frameBlending = true;
    asciiLayer.frameBlendingType = FrameBlendingType.FRAME_MIX;
  }

  var safeCharset = ${JSON.stringify(params.invertRamp ? Array.from(params.charset).reverse().join('') : params.charset)};
  textProp.expression = [
    'var ctrl = thisComp.layer("GlyphDither_Controls");',
    'var cols = Math.max(16, Math.round(ctrl.effect("Character Density")("Slider")));',
    'var tLow = ctrl.effect("Black Threshold")("Slider");',
    'var tHigh = Math.max(tLow + 0.05, ctrl.effect("White Threshold")("Slider"));',
    'var dStr = ctrl.effect("Dither Strength")("Slider");',
    'var ramp = ' + JSON.stringify(safeCharset) + ';',
    'var bayer4 = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];',
    'var src = thisComp.numLayers > 2 ? thisComp.layer(thisComp.numLayers) : null;',
    'var rows = Math.max(8, Math.round(cols / ((thisComp.width / thisComp.height) * ${params.cellAspect.toFixed(2)})));',
    'var out = "";',
    'for (var r = 0; r < rows; r++) {',
    '  for (var c = 0; c < cols; c++) {',
    '    var lum = src ? (src.sampleImage([((c+0.5)/cols)*thisComp.width, ((r+0.5)/rows)*thisComp.height], [2,2])[0]) : ((c/cols + r/rows)*0.5);',
    '    lum = clamp((lum - tLow) / (tHigh - tLow), 0, 1);',
    '    var b = (bayer4[(r % 4) * 4 + (c % 4)] / 16 - 0.5) * dStr * 0.25;',
    '    var idx = Math.min(ramp.length - 1, Math.max(0, Math.floor(clamp(lum + b, 0, 0.999) * ramp.length)));',
    '    out += ramp.charAt(idx);',
    '  }',
    '  if (r < rows - 1) out += "\\\\r";',
    '}',
    'out;'
  ].join('\\n');

  // Position top-left cleanly
  asciiLayer.property("Position").setValue([12, textDoc.fontSize + 12]);
  app.endUndoGroup();
})();
`;

  const cepManifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<ExtensionManifest Version="11.0" ExtensionBundleId="com.glyphdither.ae.panel" ExtensionBundleVersion="1.0.0"
  ExtensionBundleName="GlyphDither ASCII Shader" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <ExtensionList>
    <Extension Id="com.glyphdither.ae.panel.main" Version="1.0.0" />
  </ExtensionList>
  <ExecutionEnvironment>
    <HostList>
      <Host Name="AEFT" Version="[18.0,99.9]" />
    </HostList>
    <LocaleList>
      <Locale Code="All" />
    </LocaleList>
    <RequiredRuntimeList>
      <RequiredRuntime Name="CSXS" Version="11.0" />
    </RequiredRuntimeList>
  </ExecutionEnvironment>
  <DispatchInfoList>
    <Extension Id="com.glyphdither.ae.panel.main">
      <DispatchInfo>
        <Resources>
          <MainPath>./dist/index.html</MainPath>
          <ScriptPath>./after-effects/GlyphDither_AE_Bridge.jsx</ScriptPath>
          <CEFCommandLine>
            <Parameter>--enable-gpu-rasterization</Parameter>
            <Parameter>--ignore-gpu-blocklist</Parameter>
            <Parameter>--use-angle=d3d11</Parameter>
          </CEFCommandLine>
        </Resources>
        <Lifecycle>
          <AutoVisible>true</AutoVisible>
        </Lifecycle>
        <UI>
          <Type>Panel</Type>
          <Menu>GlyphDither ASCII Shader</Menu>
          <Geometry>
            <Size>
              <Height>760</Height>
              <Width>1180</Width>
            </Size>
            <MinSize>
              <Height>540</Height>
              <Width>820</Width>
            </MinSize>
          </Geometry>
        </UI>
      </DispatchInfo>
    </Extension>
  </DispatchInfoList>
</ExtensionManifest>
`;

  const glslShader = `// GlyphDither Standalone GLSL Fragment Shader
// Active Preset Uniform Snapshot:
//   density=${params.density}, cellAspect=${params.cellAspect}, ditherMode=${params.ditherMode}
//   threshold=[${params.thresholdLow.toFixed(2)}, ${params.thresholdHigh.toFixed(2)}], frameBlend=${params.frameBlendMode}(${params.frameBlendAmount.toFixed(2)})
//   charset=${JSON.stringify(params.charset)}

${ASCII_FRAGMENT_SRC}`;

  const presetSnapshot = JSON.stringify(
    {
      plugin: 'GlyphDither',
      targetPlatform: 'Windows x64 (Electron + Adobe After Effects)',
      exportedAt: new Date().toISOString(),
      params,
      keyframes,
      timeline: {
        fps: timeline.fps,
        duration: timeline.duration,
        workAreaStart: timeline.workAreaStart,
        workAreaEnd: timeline.workAreaEnd,
      },
    },
    null,
    2
  );

  const readmeWindows = `# GlyphDither — Windows Electron & Adobe After Effects Plugin

## 1. Run as Standalone Windows Hardware-Accelerated Electron App
Requires Node.js 20+ on Windows 10/11 (x64):

1. Extract this archive to a local folder.
2. Copy the built web bundle into \`./dist\` (or run inside the Vite workspace).
3. Install dependencies and launch with Direct3D11 GPU acceleration:
   \`\`\`powershell
   npm install
   npm start
   \`\`\`
4. Build the Windows x64 NSIS Installer (\`.exe\`):
   \`\`\`powershell
   npm run dist:win
   \`\`\`

## 2. Install as a Dockable Panel Inside Adobe After Effects (Windows)
1. Enable unsigned CEP panels in Windows Registry:
   \`HKEY_CURRENT_USER\\Software\\Adobe\\CSXS.11\` -> String \`PlayerDebugMode\` = \`1\`
2. Copy this folder into:
   \`C:\\Program Files (x86)\\Common Files\\Adobe\\CEP\\extensions\\GlyphDither\`
3. Restart Adobe After Effects and open:
   \`Window > Extensions > GlyphDither ASCII Shader\`

## 3. Instant ExtendScript Application (No Install Needed)
Run \`after-effects/GlyphDither_AE_Bridge.jsx\` directly via:
\`After Effects > File > Scripts > Run Script File...\`
This immediately creates the \`GlyphDither_Controls\` rig, custom character map, Bayer dithering expression, and your exported timeline keyframes in the active composition.
`;

  return [
    {
      path: 'after-effects/GlyphDither_AE_Bridge.jsx',
      label: 'AE ExtendScript (.jsx)',
      language: 'javascript',
      description: 'Creates expression-driven ASCII typography layer, slider controls, and keyframes in After Effects.',
      content: aeExtendScript,
    },
    {
      path: 'electron/main.js',
      label: 'Electron Windows Main',
      language: 'javascript',
      description: 'Windows-only Electron shell with D3D11 ANGLE hardware acceleration and AfterFX.exe IPC bridge.',
      content: electronMainJs,
    },
    {
      path: 'after-effects/CSXS/manifest.xml',
      label: 'AE CEP Manifest',
      language: 'xml',
      description: 'Adobe CEP 11 extension manifest for docking directly inside After Effects Window > Extensions.',
      content: cepManifestXml,
    },
    {
      path: 'shader/glyph_dither.frag.glsl',
      label: 'GLSL Fragment Shader',
      language: 'glsl',
      description: 'Hardware-accelerated WebGL2 / OpenGL 3.00 ES ASCII dithering & Sobel edge fragment shader.',
      content: glslShader,
    },
    {
      path: 'package.json',
      label: 'Electron Builder Config',
      language: 'json',
      description: 'Windows x64 NSIS installer build configuration with minimal dependency overhead.',
      content: packageJson,
    },
    {
      path: 'electron/preload.js',
      label: 'Electron Preload IPC',
      language: 'javascript',
      description: 'Secure contextBridge API exposing After Effects script sync and native Windows save dialogs.',
      content: electronPreloadJs,
    },
    {
      path: 'presets/active_preset.json',
      label: 'Preset & Keyframes',
      language: 'json',
      description: 'Complete snapshot of your current shader settings, character map, and timeline keyframes.',
      content: presetSnapshot,
    },
    {
      path: 'README-WINDOWS-INSTALL.md',
      label: 'Windows Install Guide',
      language: 'markdown',
      description: 'Quickstart guide for Windows NSIS builds, CEP panel docking, and direct ExtendScript execution.',
      content: readmeWindows,
    },
  ];
}

function hexToAeRgb(hex: string): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  const r = (((num >> 16) & 255) / 255).toFixed(3);
  const g = (((num >> 8) & 255) / 255).toFixed(3);
  const b = ((num & 255) / 255).toFixed(3);
  return `${r}, ${g}, ${b}`;
}

export async function downloadWindowsPluginZip(
  params: ShaderParams,
  keyframes: KeyframeTracks,
  timeline: TimelineState
): Promise<void> {
  const files = generatePluginBundleFiles(params, keyframes, timeline);
  const zip = new JSZip();

  for (const file of files) {
    zip.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'GlyphDither-AE-Windows-Electron.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
