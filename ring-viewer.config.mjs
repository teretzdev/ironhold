// Viewer config for the Ring level (layout of record).
export default {
  title: 'IRONHOLD MECHA DEPOT - RING LEVEL',
  subtitle: 'THE PIT / 8 bays / belt / floorplan of record',
  glb: '/worldsmith/mecha-depot/3d-ring/ironhold-mecha-depot-ring.glb',
  data: '/worldsmith/mecha-depot/3d-ring/ring-collision.json',
  fog: [190, 380],
  shadow: { left: -80, right: 80, top: 68, bottom: -68, far: 300 },
  zoneLight: { mainRange: 44, fillRange: 28, fillYMax: 4.4, fillDrop: 0.4, fillOffsets: [[-6.5, -6.0, 40], [6.5, 6.0, 40]] },
  zoneLights: [
    { p: [0, 4.4, 0], c: 0xff9f1c, i: 190 },       // THE PIT
    { p: [-44, 4.6, 0], c: 0x38bdf8, i: 130 },     // Gallery
    { p: [-28.4, 4.6, -16], c: 0x34d399, i: 100 }, // Construction
    { p: [-28.4, 4.6, 16], c: 0xfde047, i: 110 },  // Maintenance
    { p: [35, 4.8, -17], c: 0xc084fc, i: 120 },    // Staging & cranes
    { p: [37, 4.4, 0], c: 0xa3e635, i: 85 },       // Practice lane
    { p: [38, 4.4, 12], c: 0xfb7185, i: 100 },     // Armory
    { p: [45, 4.4, 25], c: 0xcbd5e1, i: 90 },      // Warehouse
    { p: [-13, 3.6, -11], c: 0x2dd4bf, i: 75 },    // Bays and belt
    { p: [13, 3.6, 11], c: 0x2dd4bf, i: 75 },
    { p: [0, 4.0, -24], c: 0xf43f5e, i: 90 },      // Arena doors
    { p: [0, 4.0, 24], c: 0xf43f5e, i: 90 },
  ],
  cams: {
    topdown: { label: 'Top-down', type: 'ortho', halfH: 35.5, pos: [1, 160, 0], up: [0, 0, -1], look: [1, 0, 0] },
    overview: { label: 'Overview', fov: 38, near: 0.5, far: 800, pos: [76, 78, 98], look: [1, 0, 0] },
    overview2: { label: 'Overview 2', fov: 38, near: 0.5, far: 800, pos: [-80, 72, 98], look: [-2, 0, 0] },
    'eye-pit': { label: 'The Pit', fov: 72, near: 0.1, far: 300, pos: [0, 0.95, 5.4], look: [0, 0.5, -12] },
    'eye-ring': { label: 'Bay ring', fov: 72, near: 0.1, far: 300, pos: [-18.0, 2.3, 2.3], look: [0, 0.2, -2.2] },
    'eye-gallery': { label: 'Gallery', fov: 68, near: 0.1, far: 300, pos: [-38.2, 2.2, 16.5], look: [-45.8, 2.5, -8.0] },
    'eye-construction': { label: 'Construction', fov: 70, near: 0.1, far: 300, pos: [-25.6, 2.2, -8.2], look: [-29.4, 2.0, -21.5] },
    'eye-maintenance': { label: 'Maintenance', fov: 70, near: 0.1, far: 300, pos: [-27.2, 2.2, 8.4], look: [-29.6, 2.2, 20.5] },
    'eye-staging': { label: 'Staging & cranes', fov: 70, near: 0.1, far: 300, pos: [24.4, 2.2, -8.2], look: [36.5, 3.0, -22.0] },
    'eye-practice': { label: 'Practice lane', fov: 62, near: 0.1, far: 300, pos: [22.6, 2.2, 0.2], look: [50, 2.0, 0] },
    'eye-armory': { label: 'Armory', fov: 70, near: 0.1, far: 300, pos: [23.2, 2.2, 6.2], look: [44, 2.0, 13.5] },
    'eye-warehouse': { label: 'Warehouse', fov: 72, near: 0.1, far: 300, pos: [39.4, 2.2, 24.6], look: [48.5, 2.0, 26.8] },
  },
  // room and door labels with info-card data (from the floorplan key and level geometry)
  rooms: [
    { id: 'pit', num: 1, name: 'THE PIT', sub: 'Area 1', center: [0, 0], radius: 7, floorY: -0.9, ceilingY: 6, labelY: 2.4, note: 'Central duel arena, 0.9 m below the floor' },
    { id: 'ring', num: 2, name: 'BAY RING & BELT', sub: 'Area 2', center: [0, 12.5], radius: 19.5, ceilingY: 6, labelY: 3.6, note: 'Eight bays round THE PIT; belt transport' },
    { id: 'arena-north', num: 3, name: 'ARENA DOORS (NORTH)', sub: 'Area 3', center: [0, -24.5], size: [9, 10], ceilingY: 5.42, note: 'Corridor to the north red blast door' },
    { id: 'arena-south', num: 3, name: 'ARENA DOORS (SOUTH)', sub: 'Area 3', center: [0, 24.5], size: [9, 10], ceilingY: 5.42, note: 'Corridor to the south red blast door' },
    { id: 'gallery', num: 4, name: 'GALLERY & MECH DISPLAY', sub: 'Area 4', center: [-44, 0], size: [17.6, 61.6], ceilingY: 6, note: 'Mechs in glass display cases' },
    { id: 'construction', num: 5, name: 'CONSTRUCTION WORK AREA', sub: 'Area 5', center: [-28.25, -16], size: [13.1, 19.6], ceilingY: 6, note: 'Mechs on stands, parts, tool benches' },
    { id: 'maintenance', num: 6, name: 'MAINTENANCE WORK AREA', sub: 'Area 6', center: [-28.25, 16], size: [13.1, 19.6], ceilingY: 6, note: 'Repairs, gear, crates' },
    { id: 'staging', num: 7, name: 'STAGING HALL & CRANES', sub: 'Area 7', center: [34.75, -17], size: [26.1, 23.6], ceilingY: 6, note: 'Three cranes, staged frames' },
    { id: 'practice', num: 8, name: 'PRACTICE LANE', sub: 'Area 8', center: [38.25, -0.45], size: [33.1, 9.5], ceilingY: 6, note: 'Striped lane from the ring to the armory' },
    { id: 'armory', num: 9, name: 'ARMORY WORKSHOP & VAULT', sub: 'Area 9', center: [38.25, 12.25], size: [33.1, 16.1], ceilingY: 6, note: 'Benches, loader arm, racks, vault cage' },
    { id: 'warehouse', num: 10, name: 'WAREHOUSE', sub: 'Area 10', center: [45.3, 25.5], size: [19, 10.6], ceilingY: 6, note: 'Stacked crates and shelves' },
    { id: 'ne-storage', num: 10, name: 'NE STORAGE BAY', sub: 'Area 10', center: [51.5, -18], size: [6.6, 25.6], ceilingY: 6, note: 'North-east store bay' },
  ],
  doors: [
    { id: 'door-east', name: 'East ring door', short: 'EAST DOOR', kind: 'door', from: 'BAY RING & BELT', to: 'PRACTICE LANE', center: [19.5, 0], width: 5, headerY: 5.3, fromCenter: [0, 0] },
    { id: 'door-west', name: 'West ring door', short: 'WEST DOOR', kind: 'door', from: 'BAY RING & BELT', to: 'GALLERY & MECH DISPLAY', center: [-19.5, 0], width: 5, headerY: 5.3, fromCenter: [0, 0] },
    { id: 'door-north', name: 'North ring door', short: 'NORTH DOOR', kind: 'door', from: 'BAY RING & BELT', to: 'ARENA DOORS (NORTH)', center: [0, -19.5], width: 6, headerY: 5.3, fromCenter: [0, 0] },
    { id: 'door-south', name: 'South ring door', short: 'SOUTH DOOR', kind: 'door', from: 'BAY RING & BELT', to: 'ARENA DOORS (SOUTH)', center: [0, 19.5], width: 6, headerY: 5.3, fromCenter: [0, 0] },
    { id: 'blast-north', name: 'North arena blast door', short: 'BLAST DOOR N', kind: 'blast door', from: 'ARENA DOORS (NORTH)', to: 'arena gate', center: [0, -29.5], width: 6.9, headerY: 5.3, fromCenter: [0, -24.5], note: 'Two red blast doors, top and bottom' },
    { id: 'blast-south', name: 'South arena blast door', short: 'BLAST DOOR S', kind: 'blast door', from: 'ARENA DOORS (SOUTH)', to: 'arena gate', center: [0, 29.5], width: 6.9, headerY: 5.3, fromCenter: [0, 24.5] },
  ],
  // mech display names in the order of ring-collision.json mechs
  mechNames: [
    'IRONHOLD CHAMPION', 'CHALLENGER FRAME', 'VANGUARD-7', 'BULWARK DEFENSE FRAME', 'IRONCLAD HEAVY ASSAULT',
    'SPECTER RECON SCOUT', 'VANGUARD-7 (GALLERY)', 'SPECTER RECON SCOUT (GALLERY)', 'BULWARK (GALLERY)',
    'IRONCLAD (GALLERY)', 'DISPLAY FRAME (GALLERY)', 'STRIPPED HULL (GALLERY)', 'PROJECT CHIMERA', 'COLOSSUS FRAME',
    'PHANTOM STEALTH UNIT', 'HAMMERMILL', 'STRIPPED HULL', 'STAGED FRAME A', 'STAGED FRAME B', 'TRAINING FRAME',
  ],
  // walkable floor shapes for walk-through mode (the ring export has no walkable graph)
  walkable: [
    { kind: 'annulus', center: [0, 0], r0: 0, r1: 19.3, floorY: 0 },
    { kind: 'circle', center: [0, 0], radius: 6.6, floorY: -0.9 },
    { kind: 'rect', min: [-52.8, -30.8], max: [-35.2, 30.8], floorY: 0 },     // gallery
    { kind: 'rect', min: [-34.8, -25.8], max: [-21.7, -6.2], floorY: 0 },     // construction
    { kind: 'rect', min: [-34.8, 6.2], max: [-21.7, 25.8], floorY: 0 },       // maintenance
    { kind: 'rect', min: [-35.2, -5.8], max: [-19.3, 5.8], floorY: 0 },       // left passage
    { kind: 'rect', min: [-4.5, -29.5], max: [4.5, -19.3], floorY: 0 },       // north arena door corridor
    { kind: 'rect', min: [-4.5, 19.3], max: [4.5, 29.5], floorY: 0 },         // south arena door corridor
    { kind: 'rect', min: [19.3, -2.5], max: [21.7, 2.5], floorY: 0 },         // east ring link
    { kind: 'rect', min: [21.7, -28.8], max: [48.2, -5.2], floorY: 0 },       // staging
    { kind: 'rect', min: [21.7, -5.2], max: [54.8, 4.3], floorY: 0 },         // practice lane
    { kind: 'rect', min: [21.7, 4.3], max: [54.8, 19.8], floorY: 0 },         // armory
    { kind: 'rect', min: [21.7, 19.8], max: [36.2, 30.8], floorY: 0 },        // armory apron
    { kind: 'rect', min: [35.8, 20.2], max: [54.8, 30.8], floorY: 0 },        // warehouse
    { kind: 'rect', min: [48.2, -30.8], max: [54.8, -5.2], floorY: 0 },       // NE storage bay
  ],
  spawn: { x: 0, z: 12.5, yaw: 0 },
  walk: { eye: 1.7, radius: 0.38, speed: 4.0, runSpeed: 8.0 },
  defaultCam: 'overview',
};
