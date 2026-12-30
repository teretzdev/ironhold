using System;
using UnityEngine;

namespace Ironhold
{
    // Exact port of the ring viewer collision (level-viewer.mjs):
    // floorAt, hitsShape, canStand. Coordinates are the map coordinates
    // (+x east, +z south) used by ring-collision.json and the web viewer.
    public class RingCollision
    {
        public const float StepHeight = 0.28f;
        public const float HeadHeight = 1.75f;

        public readonly RingDataJson data;
        public readonly float playerRadius;
        public readonly float eye;
        public readonly float walkSpeed;
        public readonly float runSpeed;

        public RingCollision(RingDataJson d)
        {
            data = d;
            playerRadius = d.walk != null ? d.walk.radius : 0.38f;
            eye = d.walk != null ? d.walk.eye : 1.7f;
            walkSpeed = d.walk != null ? d.walk.speed : 4.0f;
            runSpeed = d.walk != null ? d.walk.runSpeed : 8.0f;
        }

        static bool InShape(WalkShapeJson w, float x, float z)
        {
            if (w.kind == "rect")
                return x >= w.min[0] && x <= w.max[0] && z >= w.min[1] && z <= w.max[1];
            if (w.kind == "circle")
            {
                float dx = x - w.center[0], dz = z - w.center[1];
                return dx * dx + dz * dz <= w.radius * w.radius;
            }
            if (w.kind == "annulus")
            {
                float dx = x - w.center[0], dz = z - w.center[1];
                float d2 = dx * dx + dz * dz;
                return d2 >= w.r0 * w.r0 && d2 <= w.r1 * w.r1;
            }
            return false;
        }

        // Lowest floor of all walkable shapes that contain (x, z); null if none.
        public float? FloorAt(float x, float z)
        {
            var ws = data.walkable;
            if (ws == null) return null;
            float? best = null;
            for (int i = 0; i < ws.Length; i++)
            {
                var w = ws[i];
                if (!InShape(w, x, z)) continue;
                if (best == null || w.floorY < best.Value) best = w.floorY;
            }
            return best;
        }

        public bool HitsShape(float x, float z, float radius, float yLo, float yHi)
        {
            var c = data.collision;
            float r2 = radius * radius;

            if (c.boxes != null)
            {
                for (int i = 0; i < c.boxes.Length; i++)
                {
                    var b = c.boxes[i];
                    if (b.max[1] <= yLo || b.min[1] >= yHi) continue;
                    float x0 = b.min[0], z0 = b.min[2], x1 = b.max[0], z1 = b.max[2];
                    if (x < x0 - radius || x > x1 + radius || z < z0 - radius || z > z1 + radius) continue;
                    float px = Mathf.Clamp(x, x0, x1), pz = Mathf.Clamp(z, z0, z1);
                    float dx = x - px, dz = z - pz;
                    if (dx * dx + dz * dz < r2) return true;
                }
            }

            if (c.obbs != null)
            {
                for (int i = 0; i < c.obbs.Length; i++)
                {
                    var o = c.obbs[i];
                    if (o.y1 <= yLo || o.y0 >= yHi) continue;
                    float dx = x - o.x, dz = z - o.z;
                    float rr = Mathf.Sqrt(o.w * o.w + o.d * o.d) * 0.5f + radius;
                    if (dx * dx + dz * dz > rr * rr) continue;
                    float co = Mathf.Cos(o.rot), si = Mathf.Sin(o.rot);
                    float lx = dx * co + dz * si, lz = -dx * si + dz * co;
                    float qx = Mathf.Clamp(lx, -o.w * 0.5f, o.w * 0.5f);
                    float qz = Mathf.Clamp(lz, -o.d * 0.5f, o.d * 0.5f);
                    float ex = lx - qx, ez = lz - qz;
                    if (ex * ex + ez * ez < r2) return true;
                }
            }

            if (c.cylinders != null)
            {
                for (int i = 0; i < c.cylinders.Length; i++)
                {
                    var cy = c.cylinders[i];
                    if (cy.y1 <= yLo || cy.y0 >= yHi) continue;
                    float dx = x - cy.x, dz = z - cy.z, rr = cy.r + radius;
                    if (dx * dx + dz * dz < rr * rr) return true;
                }
            }

            if (c.arcs != null)
            {
                for (int i = 0; i < c.arcs.Length; i++)
                {
                    var a = c.arcs[i];
                    if (a.y1 <= yLo || a.y0 >= yHi) continue;
                    float dx = x - a.cx, dz = z - a.cz;
                    float d = Mathf.Sqrt(dx * dx + dz * dz);
                    float half = a.thick * 0.5f;
                    if (d < a.r - half - radius || d > a.r + half + radius) continue;
                    float ang = Mathf.Atan2(dz, dx);
                    bool inArc = false;
                    for (int k = -2; k <= 2; k++)
                    {
                        float t = ang + k * Mathf.PI * 2f;
                        if (t >= a.a0 && t <= a.a1) { inArc = true; break; }
                    }
                    if (inArc) return true;
                    for (int e = 0; e < 2; e++)
                    {
                        float t = e == 0 ? a.a0 : a.a1;
                        float ex = a.cx + a.r * Mathf.Cos(t) - x;
                        float ez = a.cz + a.r * Mathf.Sin(t) - z;
                        float rr = half + radius;
                        if (ex * ex + ez * ez < rr * rr) return true;
                    }
                }
            }
            return false;
        }

        public bool CanStand(float x, float z)
        {
            var fy = FloorAt(x, z);
            if (fy == null) return false;
            return !HitsShape(x, z, playerRadius, fy.Value + StepHeight, fy.Value + HeadHeight);
        }

        public string RoomNameAt(float x, float z)
        {
            var rs = data.rooms;
            if (rs == null) return null;
            for (int i = 0; i < rs.Length; i++)
            {
                var r = rs[i];
                if (r.center == null) continue;
                if (r.radius > 0f)
                {
                    float dx = x - r.center[0], dz = z - r.center[1];
                    if (dx * dx + dz * dz <= r.radius * r.radius) return r.name;
                }
                else if (r.size != null && r.size.Length >= 2)
                {
                    if (Mathf.Abs(x - r.center[0]) <= r.size[0] * 0.5f &&
                        Mathf.Abs(z - r.center[1]) <= r.size[1] * 0.5f) return r.name;
                }
            }
            return null;
        }
    }

    // First-person walker: port of the viewer updateWalk / enterWalk / __setWalk.
    public class RingWalker
    {
        public readonly RingCollision col;
        public float x, z, y, yaw, pitch;
        public bool started;

        public RingWalker(RingCollision collision)
        {
            col = collision;
        }

        public void Enter()
        {
            var sp = col.data.spawn;
            if (!started)
            {
                x = sp != null ? sp.x : 0f;
                z = sp != null ? sp.z : 0f;
                yaw = sp != null ? sp.yaw : 0f;
                started = true;
            }
            if (col.FloorAt(x, z) == null || !col.CanStand(x, z))
            {
                // move to the nearest clear spot around the spawn point
                bool found = false;
                for (float r = 0.5f; r <= 8f && !found; r += 0.5f)
                {
                    for (int a = 0; a < 16; a++)
                    {
                        float ang = (a / 16f) * Mathf.PI * 2f;
                        float nx = x + r * Mathf.Cos(ang), nz = z + r * Mathf.Sin(ang);
                        if (col.CanStand(nx, nz)) { x = nx; z = nz; found = true; break; }
                    }
                }
            }
            pitch = 0f;
            y = col.FloorAt(x, z) ?? 0f;
        }

        public bool Set(float nx, float nz, float nyaw)
        {
            if (!col.CanStand(nx, nz)) return false;
            x = nx; z = nz; started = true;
            yaw = nyaw;
            y = col.FloorAt(nx, nz) ?? 0f;
            return true;
        }

        public void Look(float dx, float dy)
        {
            yaw -= dx * 0.0032f;
            pitch = Mathf.Clamp(pitch + dy * 0.0032f, -1.45f, 1.45f);
        }

        // f: forward input (-1..1), s: strafe right input (-1..1), turn: +1 left / -1 right
        public void Step(float dt, float f, float s, float turn, bool run)
        {
            if (turn != 0f) yaw += turn * 1.9f * dt;
            if (f != 0f || s != 0f)
            {
                float speed = run ? col.runSpeed : col.walkSpeed;
                float len = Mathf.Sqrt(f * f + s * s);
                if (len < 1e-6f) len = 1f;
                float fwdX = -Mathf.Sin(yaw), fwdZ = -Mathf.Cos(yaw);
                float rightX = Mathf.Cos(yaw), rightZ = -Mathf.Sin(yaw);
                float vx = ((fwdX * f + rightX * s) / len) * speed * dt;
                float vz = ((fwdZ * f + rightZ * s) / len) * speed * dt;
                int steps = Mathf.Max(1, Mathf.CeilToInt(Mathf.Sqrt(vx * vx + vz * vz) / 0.15f));
                for (int i = 0; i < steps; i++)
                {
                    float sx = vx / steps, sz = vz / steps;
                    if (col.CanStand(x + sx, z)) x += sx;
                    if (col.CanStand(x, z + sz)) z += sz;
                }
            }
            float fy = col.FloorAt(x, z) ?? y;
            y += (fy - y) * Mathf.Min(1f, dt * 12f);
        }
    }
}
