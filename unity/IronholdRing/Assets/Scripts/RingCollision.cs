using System;
using System.Collections.Generic;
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

        public bool CanStand(float x, float z) { return CanStand(x, z, playerRadius); }

        // Standable for a circle of the given radius (the play-test router adds a margin).
        public bool CanStand(float x, float z, float radius)
        {
            var fy = FloorAt(x, z);
            if (fy == null) return false;
            return !HitsShape(x, z, radius, fy.Value + StepHeight, fy.Value + HeadHeight);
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

    // Grid A* route planner on the ring collision. The built-player play test uses it
    // to walk into every room with the normal input handlers. Grid cells and straight
    // line checks use the player radius plus a margin, so a route keeps clear of walls
    // when the walker stops a little short of a waypoint.
    public class RingRouter
    {
        public const float Cell = 0.4f;
        public const float Margin = 0.45f;
        readonly RingCollision col;
        readonly float radius;
        readonly float minX, minZ;
        readonly int nx, nz;
        readonly byte[] grid;
        readonly float[] gScore;
        readonly int[] came;
        readonly byte[] closed;
        readonly int[] heap;
        readonly float[] heapF;
        int heapCount;

        public RingRouter(RingCollision collision)
        {
            col = collision;
            radius = col.playerRadius + Margin;
            var ws = col.data.walkable;
            float x0 = float.MaxValue, x1 = float.MinValue, z0 = float.MaxValue, z1 = float.MinValue;
            if (ws != null)
            {
                foreach (var w in ws)
                {
                    if (w.kind == "rect" && w.min != null && w.max != null)
                    {
                        x0 = Mathf.Min(x0, w.min[0]); x1 = Mathf.Max(x1, w.max[0]);
                        z0 = Mathf.Min(z0, w.min[1]); z1 = Mathf.Max(z1, w.max[1]);
                    }
                    else if (w.kind == "circle" && w.center != null)
                    {
                        x0 = Mathf.Min(x0, w.center[0] - w.radius); x1 = Mathf.Max(x1, w.center[0] + w.radius);
                        z0 = Mathf.Min(z0, w.center[1] - w.radius); z1 = Mathf.Max(z1, w.center[1] + w.radius);
                    }
                }
            }
            if (x0 > x1) { x0 = x1 = z0 = z1 = 0f; }
            minX = x0; minZ = z0;
            nx = Mathf.Max(1, Mathf.CeilToInt((x1 - x0) / Cell) + 1);
            nz = Mathf.Max(1, Mathf.CeilToInt((z1 - z0) / Cell) + 1);
            int n = nx * nz;
            grid = new byte[n];
            gScore = new float[n];
            came = new int[n];
            closed = new byte[n];
            heap = new int[n * 4];
            heapF = new float[n * 4];
            for (int iz = 0; iz < nz; iz++)
                for (int ix = 0; ix < nx; ix++)
                    grid[iz * nx + ix] = col.CanStand(minX + ix * Cell, minZ + iz * Cell, radius) ? (byte)1 : (byte)0;
        }

        public int Cells { get { return nx * nz; } }
        public float PlanRadius { get { return radius; } }

        bool ClearLine(float ax, float az, float bx, float bz)
        {
            float dx = bx - ax, dz = bz - az;
            float d = Mathf.Sqrt(dx * dx + dz * dz);
            int n = Mathf.Max(1, Mathf.CeilToInt(d / 0.08f));
            for (int i = 0; i <= n; i++)
            {
                float t = (float)i / n;
                if (!col.CanStand(ax + dx * t, az + dz * t, radius)) return false;
            }
            return true;
        }

        bool NearestIndex(float x, float z, string room, out int bx, out int bz)
        {
            int ix0 = Mathf.RoundToInt((x - minX) / Cell), iz0 = Mathf.RoundToInt((z - minZ) / Cell);
            const int range = 80;
            float best = float.MaxValue;
            bx = -1; bz = -1;
            for (int iz = Mathf.Max(0, iz0 - range); iz <= Mathf.Min(nz - 1, iz0 + range); iz++)
                for (int ix = Mathf.Max(0, ix0 - range); ix <= Mathf.Min(nx - 1, ix0 + range); ix++)
                {
                    if (grid[iz * nx + ix] == 0) continue;
                    float wx = minX + ix * Cell, wz = minZ + iz * Cell;
                    if (room != null && col.RoomNameAt(wx, wz) != room) continue;
                    float dd = (wx - x) * (wx - x) + (wz - z) * (wz - z);
                    if (dd < best) { best = dd; bx = ix; bz = iz; }
                }
            return bx >= 0;
        }

        // Nearest clear grid cell to (x, z). When room is not null, only cells inside that room.
        public bool NearestCell(float x, float z, string room, out Vector2 point)
        {
            int bx, bz;
            if (!NearestIndex(x, z, room, out bx, out bz)) { point = Vector2.zero; return false; }
            point = new Vector2(minX + bx * Cell, minZ + bz * Cell);
            return true;
        }

        // Clear target point in the named room: the room centre when it is clear, else the
        // nearest clear cell inside the room.
        public bool RoomTarget(string name, out Vector2 target, out string detail)
        {
            var rs = col.data.rooms;
            if (rs != null)
            {
                foreach (var r in rs)
                {
                    if (r.name != name || r.center == null) continue;
                    float cx = r.center[0], cz = r.center[1];
                    if (col.CanStand(cx, cz, radius) && col.RoomNameAt(cx, cz) == name)
                    {
                        target = new Vector2(cx, cz);
                        detail = "centre";
                        return true;
                    }
                    if (NearestCell(cx, cz, name, out target)) { detail = "nearest clear cell to centre"; return true; }
                    target = Vector2.zero;
                    detail = "no clear cell in room";
                    return false;
                }
            }
            target = Vector2.zero;
            detail = "room not found";
            return false;
        }

        float Heuristic(int x, int z, int gx, int gz)
        {
            int dx = Mathf.Abs(x - gx), dz = Mathf.Abs(z - gz);
            return Mathf.Max(dx, dz) + 0.4142f * Mathf.Min(dx, dz);
        }

        void HeapPush(int node, float f)
        {
            int i = heapCount++;
            heap[i] = node; heapF[i] = f;
            while (i > 0)
            {
                int p = (i - 1) >> 1;
                if (heapF[p] <= heapF[i]) break;
                int tn = heap[p]; heap[p] = heap[i]; heap[i] = tn;
                float tf = heapF[p]; heapF[p] = heapF[i]; heapF[i] = tf;
                i = p;
            }
        }

        int HeapPop()
        {
            int top = heap[0];
            heapCount--;
            if (heapCount > 0)
            {
                heap[0] = heap[heapCount]; heapF[0] = heapF[heapCount];
                int i = 0;
                for (;;)
                {
                    int l = i * 2 + 1, r = l + 1, m = i;
                    if (l < heapCount && heapF[l] < heapF[m]) m = l;
                    if (r < heapCount && heapF[r] < heapF[m]) m = r;
                    if (m == i) break;
                    int tn = heap[m]; heap[m] = heap[i]; heap[i] = tn;
                    float tf = heapF[m]; heapF[m] = heapF[i]; heapF[i] = tf;
                    i = m;
                }
            }
            return top;
        }

        // A* route from (sx, sz) to (tx, tz), simplified to straight clear lines.
        public bool Plan(float sx, float sz, float tx, float tz, List<Vector2> route)
        {
            route.Clear();
            int sbx, sbz, gbx, gbz;
            if (!NearestIndex(sx, sz, null, out sbx, out sbz) || !NearestIndex(tx, tz, null, out gbx, out gbz)) return false;
            int n = nx * nz;
            for (int i = 0; i < n; i++) { gScore[i] = float.MaxValue; came[i] = -1; closed[i] = 0; }
            heapCount = 0;
            int si = sbz * nx + sbx, gi = gbz * nx + gbx;
            gScore[si] = 0f;
            HeapPush(si, Heuristic(sbx, sbz, gbx, gbz));
            int[] dxs = { 1, -1, 0, 0, 1, 1, -1, -1 };
            int[] dzs = { 0, 0, 1, -1, 1, -1, 1, -1 };
            float[] ws = { 1f, 1f, 1f, 1f, 1.4142f, 1.4142f, 1.4142f, 1.4142f };
            bool found = (si == gi);
            while (heapCount > 0)
            {
                int cur = HeapPop();
                if (closed[cur] != 0) continue;
                closed[cur] = 1;
                if (cur == gi) { found = true; break; }
                int cx = cur % nx, cz = cur / nx;
                for (int k = 0; k < 8; k++)
                {
                    int nxk = cx + dxs[k], nzk = cz + dzs[k];
                    if (nxk < 0 || nzk < 0 || nxk >= nx || nzk >= nz) continue;
                    int ni = nzk * nx + nxk;
                    if (grid[ni] == 0 || closed[ni] != 0) continue;
                    if (dxs[k] != 0 && dzs[k] != 0 && (grid[cz * nx + nxk] == 0 || grid[nzk * nx + cx] == 0)) continue;
                    float ng = gScore[cur] + ws[k];
                    if (ng < gScore[ni])
                    {
                        gScore[ni] = ng;
                        came[ni] = cur;
                        HeapPush(ni, ng + Heuristic(nxk, nzk, gbx, gbz));
                    }
                }
            }
            if (!found) return false;
            var cells = new List<Vector2>();
            for (int c = gi; c >= 0; c = came[c])
            {
                cells.Add(new Vector2(minX + (c % nx) * Cell, minZ + (c / nx) * Cell));
                if (c == si) break;
            }
            cells.Reverse();
            if (cells.Count > 1)
            {
                if (col.CanStand(sx, sz, radius) && ClearLine(sx, sz, cells[1].x, cells[1].y)) cells[0] = new Vector2(sx, sz);
                int last = cells.Count - 1;
                if (col.CanStand(tx, tz, radius) && ClearLine(cells[last - 1].x, cells[last - 1].y, tx, tz)) cells[last] = new Vector2(tx, tz);
            }
            route.Add(cells[0]);
            int i0 = 0;
            while (i0 < cells.Count - 1)
            {
                int j = cells.Count - 1;
                while (j > i0 + 1 && !ClearLine(cells[i0].x, cells[i0].y, cells[j].x, cells[j].y)) j--;
                route.Add(cells[j]);
                i0 = j;
            }
            return true;
        }
    }
}
