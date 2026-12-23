// Viewer config for the Hub & Spoke level (superseded reference level).
// Rooms, doors, walkable floor and mechs come from hubspoke-gameplay.json.
export default {
  title: 'IRONHOLD MECHA DEPOT - HUB & SPOKE LEVEL',
  subtitle: '8 rooms / item 52 / 40-grid',
  glb: '/worldsmith/mecha-depot/3d/ironhold-mecha-depot-hubspoke-v2.glb',
  data: '/worldsmith/mecha-depot/3d/hubspoke-gameplay.json',
  fog: [170, 330],
  shadow: { left: -75, right: 75, top: 68, bottom: -68, far: 260 },
  zoneLight: { mainRange: 40, fillRange: 30, fillYMax: 4.6, fillDrop: 0.5, fillOffsets: [[-7.4, -7.0, 46], [7.4, 7.0, 46]] },
  zoneLights: [
    { p: [-6, 5.6, -4.5], c: 0xff9f1c, i: 150 },    // THE PIT
    { p: [-39, 4.8, -4.5], c: 0x38bdf8, i: 120 },   // Gallery
    { p: [-6, 4.8, 28.5], c: 0x34d399, i: 110 },    // Staging
    { p: [21, 4.8, -6], c: 0xfb7185, i: 100 },      // Armory
    { p: [-7.5, 4.2, -33], c: 0xc084fc, i: 95 },    // Command
    { p: [24, 5.2, 28.5], c: 0xfde047, i: 130 },    // Repair
    { p: [-39, 4.8, 28.5], c: 0x2dd4bf, i: 100 },   // Maintenance
    { p: [45, 4.8, -7.5], c: 0xcbd5e1, i: 95 },     // Warehouses
  ],
  cams: {
    topdown: { label: 'Top-down', type: 'ortho', halfH: 46.5, pos: [0, 160, 0], up: [0, 0, -1], look: [0, 0, 0] },
    overview: { label: 'Overview', fov: 38, near: 0.5, far: 700, pos: [88, 82, 108], look: [0, 0, -1] },
    overview2: { label: 'Overview 2', fov: 38, near: 0.5, far: 700, pos: [-92, 74, 102], look: [-2, 0, -1] },
    'eye-pit': { label: 'The Pit', fov: 66, near: 0.1, far: 300, pos: [-6, 2.2, -17.2], look: [-6, 2.6, 9] },
    'eye-gallery': { label: 'Gallery', fov: 68, near: 0.1, far: 300, pos: [-27.0, 2.2, -4.8], look: [-44, 2.5, -5.0] },
    'eye-repair': { label: 'Repair bays', fov: 68, near: 0.1, far: 300, pos: [13.4, 2.2, 31.6], look: [28.4, 2.7, 24.6] },
    'eye-staging': { label: 'Staging', fov: 70, near: 0.1, far: 300, pos: [3.6, 2.2, 28.3], look: [-12, 2.5, 28.6] },
    'eye-armory': { label: 'Armory', fov: 70, near: 0.1, far: 300, pos: [15.4, 2.2, -5.2], look: [25.4, 2.5, -2.8] },
    'eye-command': { label: 'Command', fov: 68, near: 0.1, far: 300, pos: [-2.6, 2.2, -26.6], look: [-8.2, 2.7, -40.3] },
    'eye-maintenance': { label: 'Maintenance', fov: 74, near: 0.1, far: 300, pos: [-28.3, 2.2, 28.6], look: [-44.5, 2.5, 28.8] },
    'eye-warehouse': { label: 'Warehouse', fov: 72, near: 0.1, far: 300, pos: [40.2, 2.2, -4.4], look: [47.2, 2.4, -10.5] },
  },
  // display names for the mech keys in hubspoke-gameplay.json
  mechNames: {
    champion: 'IRONHOLD CHAMPION', challenger: 'CHALLENGER FRAME', vanguard: 'VANGUARD-7',
    specter: 'SPECTER RECON SCOUT', bulwark: 'BULWARK DEFENSE FRAME', training: 'TRAINING FRAME',
    hammermill: 'HAMMERMILL', chimera: 'PROJECT CHIMERA', colossus: 'COLOSSUS FRAME',
    phantom: 'PHANTOM STEALTH UNIT', stripped: 'STRIPPED HULL',
  },
  spawn: { x: 0, z: 9, yaw: 0 },
  walk: { eye: 1.7, radius: 0.38, speed: 4.0, runSpeed: 8.0 },
  defaultCam: 'overview',
};
