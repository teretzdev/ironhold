// One script to rebuild the IRONHOLD ring level and run the checks.
//
//   node rebuild-ring.mjs                 build web + Unity assets + player, verify + playtest
//   node rebuild-ring.mjs --skip-renders  skip the 17 web stills (render-ring.mjs)
//   node rebuild-ring.mjs --skip-player   skip the Windows player build and playtest
//   node rebuild-ring.mjs --profile       also run the frame-time profile (opens a player window)
//   node rebuild-ring.mjs --release       also package unity/IronholdRing/Build/Release/IronholdRing-win64-<date>.zip
//
// Steps: build-ring3d.mjs -> render-ring.mjs -> prepare-ring-unity.mjs -> Unity scene build
//        -> RingVerifier -> BuildWindowsPlayer -> player -ringplaytest -> optional -ringprofile
//        -> optional release zip. Exit code 1 on the first failed step.
// Set UNITY_EXE to use a Unity Editor other than 6000.3.29f1.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.join(ROOT, 'unity/IronholdRing');
const BUILD = path.join(PROJECT, 'Build');
const EXE = path.join(BUILD, 'IronholdRing.exe');
const LOGS = path.join(os.tmpdir(), 'ironhold-logs');
const UNITY = process.env.UNITY_EXE || 'C:/Program Files/Unity/Hub/Editor/6000.3.29f1/Editor/Unity.exe';
const args = process.argv.slice(2);
const skipRenders = args.includes('--skip-renders');
const skipPlayer = args.includes('--skip-player');
const wantProfile = args.includes('--profile');
const wantRelease = args.includes('--release');

fs.mkdirSync(LOGS, { recursive: true });
const t0 = Date.now();
const say = (s) => console.log(`[rebuild-ring +${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`);
const fail = (s) => { console.error(`[rebuild-ring] FAIL: ${s}`); process.exit(1); };

function run(cmd, argv, label) {
  say(label);
  const r = spawnSync(cmd, argv, { cwd: ROOT, stdio: 'inherit' });
  if (r.error) fail(`${label}: ${r.error.message}`);
  if (r.status !== 0) fail(`${label}: exit code ${r.status}`);
}

function runUnity(argv, logName, label) {
  if (!fs.existsSync(UNITY)) fail(`Unity Editor not found: ${UNITY} (set UNITY_EXE)`);
  const log = path.join(LOGS, logName);
  try { fs.rmSync(log, { force: true }); } catch {}
  say(label);
  const r = spawnSync(UNITY, [...argv, '-logFile', log], { cwd: ROOT, stdio: 'inherit' });
  const text = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  return { status: r.status, text, log };
}

function grepText(text, re) {
  return text.split(/\r?\n/).filter((l) => re.test(l)).map((l) => l.trim());
}

// 1. ring GLB + ring-collision.json
run(process.execPath, ['build-ring3d.mjs'], '1/9 build ring GLB + collision');

// 2. web stills
if (!skipRenders) run(process.execPath, ['render-ring.mjs'], '2/9 render web stills');
else say('2/9 render web stills skipped');

// 3. Unity assets (mesh, textures, ring-data.json)
run(process.execPath, ['unity/tools/prepare-ring-unity.mjs'], '3/9 prepare Unity assets');

// 4. Unity scene
{
  const r = runUnity(['-batchmode', '-quit', '-projectPath', PROJECT, '-executeMethod', 'Ironhold.EditorTools.RingSceneBuilder.Build'], 'unity-build.log', '4/9 build Unity scene');
  const hit = grepText(r.text, /RING_BUILD_OK|error CS\d+/);
  hit.forEach((l) => console.log('   ' + l));
  if (r.status !== 0 || !hit.some((l) => l.includes('RING_BUILD_OK'))) fail('Unity scene build (see ' + r.log + ')');
}

// 5. verifier (it exits the editor itself, so no -quit)
{
  const r = runUnity(['-batchmode', '-projectPath', PROJECT, '-executeMethod', 'Ironhold.EditorTools.RingVerifier.RunChecks'], 'unity-verify.log', '5/9 run RingVerifier');
  const result = grepText(r.text, /RING_VERIFY_RESULT/);
  result.forEach((l) => console.log('   ' + l));
  const line = result[result.length - 1] || '';
  const m = /RING_VERIFY_RESULT (\w+) passed=(\d+) failed=(\d+) gaps=(\d+)/.exec(line);
  if (r.status !== 0 || !m || m[1] !== 'PASS' || m[3] !== '0' || m[4] !== '0') {
    grepText(r.text, /CHECK (FAIL|GAP)/).forEach((l) => console.error('   ' + l));
    fail('RingVerifier (see ' + r.log + ')');
  }
}

if (!skipPlayer) {
  // 6. Windows player
  {
    const r = runUnity(['-batchmode', '-quit', '-projectPath', PROJECT, '-executeMethod', 'Ironhold.EditorTools.RingSceneBuilder.BuildWindowsPlayer'], 'unity-player.log', '6/9 build Windows player');
    const hit = grepText(r.text, /RING_PLAYER_BUILD|error CS\d+/);
    hit.forEach((l) => console.log('   ' + l));
    if (r.status !== 0 || !fs.existsSync(EXE)) fail('Windows player build (see ' + r.log + ')');
  }
  // 7. play test in the built player
  {
    const log = path.join(LOGS, 'ring-playtest.log');
    try { fs.rmSync(log, { force: true }); } catch {}
    say('7/9 play test in the built player');
    const r = spawnSync(EXE, ['-batchmode', '-ringplaytest', '-logFile', log], { cwd: ROOT, stdio: 'inherit' });
    const text = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
    const result = grepText(text, /RING_PLAYTEST_RESULT/);
    grepText(text, /RING_PLAYTEST FAIL|RING_PLAYTEST_ROUTE/).forEach((l) => console.error('   ' + l));
    result.forEach((l) => console.log('   ' + l));
    if (r.status !== 0 || !result.some((l) => l.includes('RING_PLAYTEST_RESULT PASS'))) fail('play test (see ' + log + ')');
  }
  // 8. optional frame-time profile (windowed player; opens a window for ~2 s)
  if (wantProfile) {
    const log = path.join(LOGS, 'ring-profile.log');
    try { fs.rmSync(log, { force: true }); } catch {}
    say('8/9 frame-time profile in the built player (windowed)');
    const r = spawnSync(EXE, ['-ringprofile', '240', '-screen-fullscreen', '0', '-screen-width', '1600', '-screen-height', '900', '-logFile', log], { cwd: ROOT, stdio: 'inherit' });
    const text = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
    const lines = grepText(text, /RING_PROFILE/);
    lines.forEach((l) => console.log('   ' + l));
    if (r.status !== 0 || lines.length === 0) fail('frame-time profile (see ' + log + ')');
  } else {
    say('8/9 frame-time profile skipped (use --profile)');
  }
} else {
  say('6-8/9 player build, play test and profile skipped');
}

// 9. optional release package (local only; Build/ is ignored by git)
if (wantRelease) {
  if (!fs.existsSync(EXE)) fail('release: player exe missing');
  say('9/9 package release zip');
  const outDir = path.join(BUILD, 'Release');
  const stage = path.join(BUILD, 'Release', 'stage');
  const now = new Date();
  const date = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const zip = path.join(outDir, `IronholdRing-win64-${date}.zip`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  for (const name of fs.readdirSync(BUILD)) {
    if (name === 'Release') continue;
    fs.cpSync(path.join(BUILD, name), path.join(stage, name), { recursive: true });
  }
  fs.rmSync(zip, { force: true });
  const ps = `$ErrorActionPreference='Stop'; Compress-Archive -Path '${stage.replace(/'/g, "''")}\\*' -DestinationPath '${zip.replace(/'/g, "''")}' -CompressionLevel Optimal -Force`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { cwd: ROOT, stdio: 'inherit' });
  if (r.error || r.status !== 0 || !fs.existsSync(zip)) fail('release zip failed');
  fs.rmSync(stage, { recursive: true, force: true });
  const size = fs.statSync(zip).size;
  const sha = spawnSync('powershell.exe', ['-NoProfile', '-Command', `(Get-FileHash -Algorithm SHA256 -LiteralPath '${zip.replace(/'/g, "''")}').Hash`], { encoding: 'utf8' });
  const hash = (sha.stdout || '').trim();
  const sums = path.join(outDir, 'SHA256SUMS.txt');
  fs.writeFileSync(sums, `${hash}  ${path.basename(zip)}\n`);
  console.log(`   ${path.relative(ROOT, zip).replace(/\\/g, '/')}  ${(size / 1048576).toFixed(1)} MB  sha256 ${hash}`);
} else {
  say('9/9 release zip skipped (use --release)');
}

say('ALL DONE');
