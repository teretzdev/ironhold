/* Light runner mech parts: two legs with reverse-bent and/or extra joints,
   plus arms that are shaped like legs and used as weapons. */
export const RUNNER_PARTS = {
  legs_runner_rev: {
    group: 'legs', name: 'Runner reverse-bent legs', note: 'Digitigrade two-segment legs, knee bent back', pair: false,
    mountY: 3.0, gait: 'biped',
    build: (p) => {
      for (const s of [-1, 1]) {
        const x = s * 0.9;
        p.box('mech_dark', x, 0, 0.32, 0.72, 0.24, 1.05);
        p.box('mech_hazard', x, 0.24, 0.72, 0.5, 0.14, 0.3);
        p.box('mech_frame', x, 0.32, 0.05, 0.48, 0.18, 0.58);
        p.box('mech_steel', x, 0.92, 0.16, 0.42, 1.15, 0.48);
        p.box('mech_frame', x, 1.72, -0.05, 0.52, 0.24, 0.62);
        p.box('mech_light', x, 2.28, -0.26, 0.48, 1.05, 0.52);
        p.box('mech_dark', x, 2.82, -0.08, 0.58, 0.22, 0.66);
      }
      p.box('mech_steel', 0, 2.96, 0.1, 1.75, 0.24, 0.58);
      p.box('mech_frame', 0, 3.06, 0, 1.95, 0.16, 0.95);
    },
  },
  legs_runner_extra: {
    group: 'legs', name: 'Runner extra-joint legs', note: 'Three-segment spring legs with an extra knee joint', pair: false,
    mountY: 3.0, gait: 'biped',
    build: (p) => {
      for (const s of [-1, 1]) {
        const x = s * 0.9;
        p.box('mech_dark', x, 0, 0.32, 0.72, 0.24, 1.05);
        p.box('mech_hazard', x, 0.24, 0.72, 0.5, 0.14, 0.3);
        p.box('mech_frame', x, 0.32, 0.05, 0.48, 0.18, 0.58);
        p.box('mech_steel', x, 0.62, 0.2, 0.4, 0.6, 0.44);
        p.box('mech_hazard', x, 1.08, 0.1, 0.48, 0.2, 0.52);
        p.box('mech_steel', x, 1.42, 0.05, 0.44, 0.68, 0.48);
        p.box('mech_frame', x, 1.72, -0.05, 0.52, 0.24, 0.62);
        p.box('mech_light', x, 2.28, -0.26, 0.48, 1.05, 0.52);
        p.box('mech_dark', x, 2.82, -0.08, 0.58, 0.22, 0.66);
      }
      p.box('mech_steel', 0, 2.96, 0.1, 1.75, 0.24, 0.58);
      p.box('mech_frame', 0, 3.06, 0, 1.95, 0.16, 0.95);
    },
  },
  legs_runner_both: {
    group: 'legs', name: 'Runner double-joint legs', note: 'Reverse-bent legs with an extra joint', pair: false,
    mountY: 3.0, gait: 'biped',
    build: (p) => {
      for (const s of [-1, 1]) {
        const x = s * 0.9;
        p.box('mech_dark', x, 0, 0.32, 0.72, 0.24, 1.05);
        p.box('mech_hazard', x, 0.24, 0.72, 0.5, 0.14, 0.3);
        p.box('mech_frame', x, 0.32, 0.05, 0.48, 0.18, 0.58);
        p.box('mech_steel', x, 0.62, 0.2, 0.4, 0.6, 0.44);
        p.box('mech_hazard', x, 1.08, 0.1, 0.48, 0.2, 0.52);
        p.box('mech_steel', x, 1.42, 0.05, 0.44, 0.68, 0.48);
        p.box('mech_frame', x, 1.72, -0.05, 0.52, 0.24, 0.62);
        p.box('mech_light', x, 2.28, -0.26, 0.48, 1.05, 0.52);
        p.box('mech_dark', x, 2.82, -0.08, 0.58, 0.22, 0.66);
      }
      p.box('mech_steel', 0, 2.96, 0.1, 1.75, 0.24, 0.58);
      p.box('mech_frame', 0, 3.06, 0, 1.95, 0.16, 0.95);
    },
  },
};