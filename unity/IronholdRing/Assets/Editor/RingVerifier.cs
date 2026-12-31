using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Ironhold.EditorTools
{
    // Opens the built ring scene and checks the Unity conversion:
    // data counts, scene objects, flood-fill reachability, walk routes through
    // every door and the stairs, wall / glass stops. Also renders screenshots.
    // Run with:
    //   Unity.exe -batchmode -projectPath unity/IronholdRing \
    //     -executeMethod Ironhold.EditorTools.RingVerifier.RunChecks -logFile verify.log
    public static class RingVerifier
    {
        const string ScenePath = "Assets/Scenes/RingLevel.unity";
        static int passed, failed, gaps;

        static void Check(string name, bool ok, string detail)
        {
            if (ok) passed++; else failed++;
            Debug.Log((ok ? "CHECK PASS " : "CHECK FAIL ") + name + " :: " + detail);
        }

        [MenuItem("Ironhold/Verify Ring Scene")]
        public static void RunChecks()
        {
            passed = failed = gaps = 0;
            try { RunInner(); }
            catch (Exception e)
            {
                failed++;
                Debug.LogError("CHECK FAIL exception :: " + e);
            }
            bool ok = failed == 0 && gaps == 0; // a gap is an isolated room or walk route, so it fails the run too
            Debug.Log("RING_VERIFY_RESULT " + (ok ? "PASS" : "FAIL") + " passed=" + passed + " failed=" + failed + " gaps=" + gaps);
            EditorApplication.Exit(ok ? 0 : 1);
        }

        static float[,] Pts(params float[] flat)
        {
            int n = flat.Length / 2;
            var r = new float[n, 2];
            for (int i = 0; i < n; i++) { r[i, 0] = flat[i * 2]; r[i, 1] = flat[i * 2 + 1]; }
            return r;
        }

        static void RunInner()
        {
            var data = RingStore.Load();
            var col = new RingCollision(data);

            // ---------------------------------------------------------- data ----
            var c = data.collision;
            Check("collision boxes", c.boxes != null && c.boxes.Length == data.counts.boxes && c.boxes.Length > 0, c.boxes.Length + " boxes, counts.boxes " + data.counts.boxes);
            Check("collision obbs", c.obbs != null && c.obbs.Length == data.counts.obbs && c.obbs.Length > 0, c.obbs.Length + " obbs, counts.obbs " + data.counts.obbs);
            Check("collision cylinders", c.cylinders != null && c.cylinders.Length == data.counts.cylinders && c.cylinders.Length > 0, c.cylinders.Length + " cylinders, counts.cylinders " + data.counts.cylinders);
            Check("collision arcs", c.arcs != null && c.arcs.Length == data.counts.arcs && c.arcs.Length > 0, c.arcs.Length + " arcs, counts.arcs " + data.counts.arcs);
            Check("walkable shapes", data.walkable != null && data.walkable.Length == data.counts.walkable && data.walkable.Length > 0, data.walkable.Length + " walkable, counts.walkable " + data.counts.walkable);
            Check("rooms and doors", data.rooms.Length == 14 && data.doors.Length == 19, data.rooms.Length + " rooms, " + data.doors.Length + " doors");
            Check("spawn standable", col.CanStand(data.spawn.x, data.spawn.z), "spawn (" + data.spawn.x + "," + data.spawn.z + ") floor " + col.FloorAt(data.spawn.x, data.spawn.z));
            Check("fill lights data", data.fillLights != null && data.fillLights.Length == 28, (data.fillLights != null ? data.fillLights.Length : 0) + " fill lights (2 per zone x 14)");
            Check("mech names data", data.mechNames != null && data.mechNames.Length == data.mechs.Length && data.mechNames.Length == 18,
                (data.mechNames != null ? data.mechNames.Length : 0) + " mech names for " + data.mechs.Length + " mechs");

            // ------------------------------------------- doors and mech pass ---
            var dcl = data.doorClearance;
            int linkCount = dcl != null && dcl.doors != null ? dcl.doors.Length : 0;
            bool allLinksWalk = true;
            float minDoor = 99f;
            string minDoorId = "?";
            int doorLinks = 0, passageLinks = 0;
            float hall2Clear = -1f;
            int hall2Mechs = -1;
            if (dcl != null && dcl.doors != null)
            {
                foreach (var d in dcl.doors)
                {
                    if (d.kind == "door")
                    {
                        doorLinks++;
                        if (d.clearWidth < minDoor) { minDoor = d.clearWidth; minDoorId = d.id; }
                    }
                    if (d.passage)
                    {
                        passageLinks++;
                        if (!d.walkerFits) allLinksWalk = false;
                    }
                    if (d.id == "hall-2") { hall2Clear = d.clearWidth; hall2Mechs = d.mechsPass != null ? d.mechsPass.Length : 0; }
                }
            }
            Check("door clearance data", dcl != null && linkCount == 19 && doorLinks == 15 && passageLinks == 17 && allLinksWalk,
                linkCount + " links (" + doorLinks + " doors, " + passageLinks + " passages), narrowest door " + minDoorId + " " + minDoor.ToString("0.00") + " m, all passages fit the 0.76 m walker");
            Check("hall-2 open, door-9 to door-10",
                hall2Clear >= 4.0f && hall2Clear <= 5.0f && hall2Mechs == 4 && col.CanStand(-82.5f, 17.5f) && col.CanStand(-37.5f, 17.5f),
                "hall-2 clear " + hall2Clear.ToString("0.00") + " m, fits " + hall2Mechs + " mechs, doorway points at x=-82.5 and x=-37.5 standable");
            string fewestMechs = dcl != null && dcl.mechsFitNarrowest != null ? string.Join(",", dcl.mechsFitNarrowest) : "";
            Check("mech pass by turning circle", dcl != null && dcl.narrowestDoorWidth >= 3.3f && dcl.narrowestDoorWidth < 4.0f && dcl.mechsFitNarrowest != null && dcl.mechsFitNarrowest.Length == 1,
                "narrowest door " + (dcl != null ? dcl.narrowestDoorWidth.ToString("0.00") : "?") + " m fits " + fewestMechs + " only");
            string blastDetail = "";
            bool blastOk = dcl != null && dcl.doors != null;
            int blastCount = 0, d2Fit = 0, d4Fit = 0;
            if (dcl != null && dcl.doors != null)
            {
                foreach (var d in dcl.doors)
                {
                    if (d.kind == "blast door")
                    {
                        blastCount++;
                        bool parked = !d.passage && d.clearWidth == 0f && !d.walkerFits && !d.floorPassageOpen && (d.mechsPass == null || d.mechsPass.Length == 0);
                        bool blocked = d.center != null && !col.CanStand(d.center[0], d.center[1]);
                        if (!parked || !blocked) blastOk = false;
                        blastDetail += d.id + " passage=" + d.passage + " state=" + d.state + " centreWalkable=" + !blocked + " panelY=" + (d.panelY != null ? d.panelY[0] + ".." + d.panelY[1] : "?") + "; ";
                    }
                    if (d.id == "door-2" && d.mechsPass != null) d2Fit = d.mechsPass.Length;
                    if (d.id == "door-4" && d.mechsPass != null) d4Fit = d.mechsPass.Length;
                }
            }
            if (blastCount != 2) blastOk = false;
            Check("arena blast panels parked, not passages", blastOk, blastDetail + "arena walls at x=25 and x=70");

            bool passOk = dcl != null && dcl.doors != null;
            string passBad = "";
            int checkedLinks = 0;
            if (dcl != null && dcl.doors != null)
            {
                foreach (var d in dcl.doors)
                {
                    if (!d.passage)
                    {
                        if (d.mechsPass != null && d.mechsPass.Length != 0) { passOk = false; passBad += d.id + " no-passage but lists mechs; "; }
                        continue;
                    }
                    int expect = 0;
                    foreach (var m in data.mechs) if (m.width <= d.clearWidth + 0.001f && m.height <= d.clearHeight + 0.001f) expect++;
                    int got = d.mechsPass != null ? d.mechsPass.Length : -1;
                    if (expect != got) { passOk = false; passBad += d.id + " expect " + expect + " got " + got + "; "; }
                    checkedLinks++;
                }
            }
            Check("mech pass matches clear width and height", passOk && checkedLinks == 17,
                checkedLinks + " passages: mechsPass = mechs with turning-circle width <= clearWidth and height <= clearHeight" + (passBad.Length > 0 ? "; " + passBad : ""));
            Check("arena mech route via door-2 and door-4", d2Fit == 7 && d4Fit == 7, "door-2 clear " + (dcl != null ? "fits " + d2Fit : "?") + " mechs, door-4 fits " + d4Fit + " mechs");

            // --------------------------------------------------------- scene ----
            if (!File.Exists(ScenePath)) throw new Exception("scene missing: " + ScenePath);
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var mrs = UnityEngine.Object.FindObjectsByType<MeshRenderer>(FindObjectsSortMode.None);
            Check("scene mesh renderer", mrs.Length == 1, mrs.Length + " MeshRenderer objects");
            var cam = Camera.main;
            Check("scene camera", cam != null, cam != null ? cam.name : "no MainCamera");
            var lights = UnityEngine.Object.FindObjectsByType<Light>(FindObjectsSortMode.None);
            int dirs = 0, points = 0, zones = 0, fills = 0;
            foreach (var l in lights)
            {
                if (l.type == LightType.Directional) dirs++;
                else if (l.type == LightType.Point)
                {
                    points++;
                    if (l.name.StartsWith("Zone Light")) zones++;
                    else if (l.name.StartsWith("Fill Light")) fills++;
                }
            }
            Check("scene lights", dirs == 3 && zones == 14 && fills == 28 && points == 42, dirs + " directional, " + zones + " zone + " + fills + " fill point lights");
            GameObject model = GameObject.Find("Ring Model");
            Mesh mesh = model != null && model.GetComponent<MeshFilter>() != null ? model.GetComponent<MeshFilter>().sharedMesh : null;
            Check("scene mesh asset", mesh != null, mesh != null ? mesh.vertexCount + " verts, " + (mesh.triangles.Length / 3) + " tris, " + mesh.subMeshCount + " submeshes" : "no mesh");
            if (mesh != null)
            {
                Check("mesh counts", mesh.vertexCount == 168136 && mesh.subMeshCount == 4 && mesh.triangles.Length / 3 == 84068,
                    mesh.vertexCount + " verts, " + (mesh.triangles.Length / 3) + " tris, " + mesh.subMeshCount + " submeshes");
                var mats = model.GetComponent<MeshRenderer>().sharedMaterials;
                bool matsOk = mats.Length == 4;
                string names = "";
                for (int i = 0; i < mats.Length; i++)
                {
                    if (mats[i] == null || mats[i].shader == null || !mats[i].shader.name.StartsWith("Ironhold/")) matsOk = false;
                    names += (i > 0 ? ", " : "") + (mats[i] != null && mats[i].shader != null ? mats[i].shader.name : "null");
                }
                Check("mesh materials", matsOk, names);
            }

            // --------------------------------------------------- flood fill ----
            const float step = 0.2f, xmin = -110f, xmax = 130f, zmin = -75f, zmax = 50f;
            int nx = Mathf.CeilToInt((xmax - xmin) / step) + 1;
            int nz = Mathf.CeilToInt((zmax - zmin) / step) + 1;
            var stand = new bool[nx * nz];
            for (int iz = 0; iz < nz; iz++)
            {
                float z = zmin + iz * step;
                for (int ix = 0; ix < nx; ix++)
                    stand[iz * nx + ix] = col.CanStand(xmin + ix * step, z);
            }
            var reach = new bool[nx * nz];
            int sx = Mathf.RoundToInt((data.spawn.x - xmin) / step), sz = Mathf.RoundToInt((data.spawn.z - zmin) / step);
            var queue = new Queue<int>();
            if (stand[sz * nx + sx]) { reach[sz * nx + sx] = true; queue.Enqueue(sz * nx + sx); }
            int standCount = 0, reachCount = 0;
            for (int i = 0; i < stand.Length; i++) if (stand[i]) standCount++;
            int[] dx4 = { 1, -1, 0, 0 }, dz4 = { 0, 0, 1, -1 };
            while (queue.Count > 0)
            {
                int cur = queue.Dequeue();
                reachCount++;
                int cx = cur % nx, cz = cur / nx;
                for (int k = 0; k < 4; k++)
                {
                    int ax = cx + dx4[k], az = cz + dz4[k];
                    if (ax < 0 || az < 0 || ax >= nx || az >= nz) continue;
                    int ni = az * nx + ax;
                    if (!stand[ni] || reach[ni]) continue;
                    reach[ni] = true;
                    queue.Enqueue(ni);
                }
            }
            Check("flood fill parity with JS reference", reachCount > 350000 && reachCount <= standCount && standCount > 350000 && standCount < 360000,
                reachCount + " reachable cells of " + standCount + " standable (JS reference: 353206 of 353495)");
            foreach (var r in data.rooms)
            {
                int cnt = 0;
                if (r.center == null) continue;
                float rx = r.radius > 0 ? r.radius : (r.size != null ? Mathf.Max(r.size[0], r.size[1]) * 0.5f : 0f);
                for (int iz = 0; iz < nz; iz++)
                {
                    float z = zmin + iz * step;
                    if (z < r.center[1] - rx || z > r.center[1] + rx) continue;
                    for (int ix = 0; ix < nx; ix++)
                    {
                        if (!reach[iz * nx + ix]) continue;
                        float x = xmin + ix * step;
                        bool inside;
                        if (r.radius > 0)
                        {
                            float ddx = x - r.center[0], ddz = z - r.center[1];
                            inside = ddx * ddx + ddz * ddz <= r.radius * r.radius;
                        }
                        else
                        {
                            inside = r.size != null && Mathf.Abs(x - r.center[0]) <= r.size[0] * 0.5f && Mathf.Abs(z - r.center[1]) <= r.size[1] * 0.5f;
                        }
                        if (inside) cnt++;
                    }
                }
                if (cnt > 5) Check("room reachable " + r.id, true, cnt + " cells");
                else { gaps++; Debug.Log("CHECK GAP room " + r.id + " :: 0 reachable cells from spawn in the source collision data (room is isolated)"); }
            }
            int doorOk = 0;
            foreach (var d in data.doors)
            {
                if (d.center != null && col.CanStand(d.center[0], d.center[1])) doorOk++;
                else Debug.Log("CHECK INFO door not standable at raw centre " + d.id);
            }
            Check("door centres standable", doorOk >= data.doors.Length - 2, doorOk + " of " + data.doors.Length + " door centres");

            // ---------------------------------------------- hall-2 continuity ---
            {
                // three lanes along the staff hallway must be clear for the walker from end to end
                int lanesOk = 0, samples = 0;
                foreach (float lz in new[] { 16.5f, 17.5f, 18.5f })
                {
                    bool laneOk = true;
                    for (float lx = -102f; lx <= -22f + 1e-4f; lx += 0.2f)
                    {
                        samples++;
                        if (!col.CanStand(lx, lz)) { laneOk = false; break; }
                    }
                    if (laneOk) lanesOk++;
                }
                Check("hall-2 corridor clear end to end", lanesOk == 3, lanesOk + " of 3 lanes clear at z = 16.5 / 17.5 / 18.5 from x = -102 to -22 (" + samples + " samples)");

                // walker goes from the practice lane through door-9, along hall-2, out door-10 to the gallery
                var hw = new RingWalker(col);
                bool hStart = hw.Set(-82.5f, 8f, 0f);
                float hdt = 1f / 120f, ht = 0f;
                var hwps = new[] { new Vector2(-82.5f, 17.5f), new Vector2(-37.5f, 17.5f), new Vector2(-37.5f, 8f) };
                string hwhy = "";
                for (int p = 0; p < hwps.Length && hwhy.Length == 0; p++)
                {
                    bool reached = false;
                    for (; ht < 120f; ht += hdt)
                    {
                        float dx = hwps[p].x - hw.x, dz = hwps[p].y - hw.z;
                        if (Mathf.Sqrt(dx * dx + dz * dz) <= 0.3f) { reached = true; break; }
                        hw.yaw = Mathf.Atan2(-dx, -dz);
                        hw.Step(hdt, 1f, 0f, 0f, false);
                    }
                    if (!reached) hwhy = "stopped near waypoint " + p + " (" + hwps[p].x.ToString("0.0") + "," + hwps[p].y.ToString("0.0") + ") at (" + hw.x.ToString("0.00") + "," + hw.z.ToString("0.00") + ")";
                }
                Check("walker door-9 through hall-2 to door-10", hStart && hwhy.Length == 0,
                    hwhy.Length == 0 ? "practice lane (-82.5, 8) -> door-9 -> hall-2 -> door-10 -> gallery (-37.5, 8) in " + ht.ToString("0.0") + " s" : hwhy);
            }

            // ------------------------------------- walk from spawn to every room --
            // Paths come from the flood-fill grid; the walker follows them with
            // the real RingWalker collision code (4 m/s, 0.15 m substeps).
            int[] rdx = { 1, -1, 0, 0 }, rdz = { 0, 0, 1, -1 };
            foreach (var r in data.rooms)
            {
                if (r.center == null) continue;
                int tix = -1, tiz = -1;
                float bestD = float.MaxValue;
                float rx = r.radius > 0 ? r.radius : (r.size != null ? Mathf.Max(r.size[0], r.size[1]) * 0.5f : 0f);
                for (int iz = 0; iz < nz; iz++)
                {
                    float z = zmin + iz * step;
                    if (z < r.center[1] - rx || z > r.center[1] + rx) continue;
                    for (int ix = 0; ix < nx; ix++)
                    {
                        int ci = iz * nx + ix;
                        if (!reach[ci]) continue;
                        float x = xmin + ix * step;
                        bool inside;
                        if (r.radius > 0) { float ddx = x - r.center[0], ddz = z - r.center[1]; inside = ddx * ddx + ddz * ddz <= r.radius * r.radius; }
                        else inside = r.size != null && Mathf.Abs(x - r.center[0]) <= r.size[0] * 0.5f && Mathf.Abs(z - r.center[1]) <= r.size[1] * 0.5f;
                        if (!inside) continue;
                        float dd = (x - r.center[0]) * (x - r.center[0]) + (z - r.center[1]) * (z - r.center[1]);
                        if (dd < bestD) { bestD = dd; tix = ix; tiz = iz; }
                    }
                }
                if (tix < 0)
                {
                    gaps++;
                    Debug.Log("CHECK GAP walk spawn to " + r.id + " :: no reachable cell in this room (isolated in the source collision data)");
                    continue;
                }
                int sIdx = sz * nx + sx, tIdx = tiz * nx + tix;
                var parent = new int[nx * nz];
                for (int i = 0; i < parent.Length; i++) parent[i] = -1;
                parent[sIdx] = sIdx;
                var bq = new Queue<int>();
                bq.Enqueue(sIdx);
                while (bq.Count > 0)
                {
                    int cur = bq.Dequeue();
                    if (cur == tIdx) break;
                    int cxp = cur % nx, czp = cur / nx;
                    for (int k = 0; k < 4; k++)
                    {
                        int ax = cxp + rdx[k], az = czp + rdz[k];
                        if (ax < 0 || az < 0 || ax >= nx || az >= nz) continue;
                        int ni = az * nx + ax;
                        if (!reach[ni] || parent[ni] != -1) continue;
                        parent[ni] = cur;
                        bq.Enqueue(ni);
                    }
                }
                var cells = new List<int>();
                for (int c2 = tIdx; ; c2 = parent[c2]) { cells.Add(c2); if (c2 == sIdx) break; }
                cells.Reverse();
                var wps = new List<Vector2>();
                for (int i = 0; i < cells.Count; i++)
                {
                    bool corner = i == 0 || i == cells.Count - 1;
                    if (!corner)
                    {
                        int a = cells[i - 1], b = cells[i], c2 = cells[i + 1];
                        int d1x = (b % nx) - (a % nx), d1z = (b / nx) - (a / nx);
                        int d2x = (c2 % nx) - (b % nx), d2z = (c2 / nx) - (b / nx);
                        corner = d1x != d2x || d1z != d2z;
                    }
                    if (corner) wps.Add(new Vector2(xmin + (cells[i] % nx) * step, zmin + (cells[i] / nx) * step));
                }
                WalkWaypoints(col, "walk spawn to " + r.id, wps);
            }

            // -------------------------------------------------------- stairs ----
            {
                var w = new RingWalker(col);
                bool startOk = w.Set(0f, 12f, 0f);
                float dt = 1f / 60f;
                float tx = 0f, tz = 29.2f;
                for (int i = 0; i < 60 * 20; i++)
                {
                    float dx = tx - w.x, dz = tz - w.z;
                    if (Mathf.Sqrt(dx * dx + dz * dz) <= 0.4f) break;
                    w.yaw = Mathf.Atan2(-dx, -dz);
                    w.Step(dt, 1f, 0f, 0f, false);
                }
                float fy = col.FloorAt(w.x, w.z) ?? 99f;
                Check("entrance stairs floor", startOk && Mathf.Abs(fy - (-0.55f)) < 0.02f, "at (" + w.x.ToString("0.00") + "," + w.z.ToString("0.00") + ") floor " + fy.ToString("0.00"));
                // keep walking down the stairs: must stop at the bottom edge (z = 30)
                w.yaw = Mathf.PI; // forward = +z in map space
                for (int i = 0; i < 120; i++) w.Step(dt, 1f, 0f, 0f, false);
                Check("entrance stairs bottom stop", w.z > 29.6f && w.z <= 30.01f && col.FloorAt(w.x, 30.2f) == null && !col.CanStand(w.x, 30.2f),
                    "stopped at z=" + w.z.ToString("0.00") + " (stairs end at 30.0)");
            }

            // ---------------------------------------------------- wall / glass --
            {
                var w = new RingWalker(col);
                w.Set(15f, -10f, -Mathf.PI * 0.5f); // forward = +x
                for (int i = 0; i < 150; i++) w.Step(1f / 60f, 1f, 0f, 0f, false);
                Check("pit east wall stop", w.x > 18.8f && w.x < 19.8f && !col.CanStand(w.x + 0.25f, w.z), "stopped at x=" + w.x.ToString("0.00") + " (pit edge at 20.0)");

                var g = new RingWalker(col);
                bool gStart = g.Set(-29.5f, -1.5f, 0f); // forward = -z into the display case
                for (int i = 0; i < 120; i++) g.Step(1f / 60f, 1f, 0f, 0f, false);
                Check("gallery display case glass stop", gStart && g.z < -2.9f && g.z > -3.5f && !col.CanStand(g.x, g.z - 0.05f), "stopped at z=" + g.z.ToString("0.00") + " (glass at -3.55)");
            }

            // -------------------------------------------------------- renders ---
            if (cam != null)
            {
                string shotDir = Path.GetFullPath(Path.Combine(Application.dataPath, "../Screenshots"));
                Directory.CreateDirectory(shotDir);
                foreach (var key in new[] { "overview", "topdown", "eye-pit", "eye-ring", "eye-gallery", "eye-staging" })
                {
                    int idx = RingViewController.FindCam(data, key);
                    RingViewController.ApplyPreset(cam, data, data.cams[idx]);
                    RenderShot(cam, Path.Combine(shotDir, key + ".png"));
                }
                RingViewController.ApplyWalkPose(cam, col, 2.5f, -47.5f, Mathf.PI * 0.5f, 0f);
                RenderShot(cam, Path.Combine(shotDir, "walk-ring.png"));
                RingViewController.ApplyWalkPose(cam, col, -32f, 4f, 1.28f, 0f);
                RenderShot(cam, Path.Combine(shotDir, "walk-gallery.png"));
                RingViewController.ApplyWalkPose(cam, col, 0f, 19f, Mathf.PI, 0f);
                RenderShot(cam, Path.Combine(shotDir, "walk-stairs.png"));
                Check("screenshots rendered", Directory.GetFiles(shotDir, "*.png").Length >= 9, shotDir);
                // restore default camera transform
                RingViewController.ApplyPreset(cam, data, data.cams[RingViewController.FindCam(data, data.defaultCam)]);
            }
        }

        static void WalkWaypoints(RingCollision col, string name, List<Vector2> wps)
        {
            var w = new RingWalker(col);
            var sp = col.data.spawn;
            if (!w.Set(sp.x, sp.z, 0f)) { Check(name, false, "spawn not standable"); return; }
            float dt = 1f / 240f, total = 0f;
            for (int p = 0; p < wps.Count; p++)
            {
                float tx = wps[p].x, tz = wps[p].y;
                bool reached = false;
                int stuck = 0;
                float lastX = w.x, lastZ = w.z, t = 0f;
                float tol = (p == wps.Count - 1) ? 0.35f : 0.025f;
                for (; t < 120f; t += dt)
                {
                    float dx = tx - w.x, dz = tz - w.z;
                    float dist = Mathf.Sqrt(dx * dx + dz * dz);
                    if (dist <= tol) { reached = true; break; }
                    w.yaw = Mathf.Atan2(-dx, -dz);
                    w.Step(dt, 1f, 0f, 0f, false);
                    if (Mathf.Abs(w.x - lastX) + Mathf.Abs(w.z - lastZ) < 0.0005f) stuck++; else stuck = 0;
                    if (stuck > 40) break;
                    lastX = w.x; lastZ = w.z;
                }
                total += t;
                if (!reached)
                {
                    var sb = new System.Text.StringBuilder();
                    for (int q = 0; q < wps.Count && q < 40; q++) sb.Append("(" + wps[q].x.ToString("0.0") + "," + wps[q].y.ToString("0.0") + ") ");
                    Debug.Log("WAYPOINTS " + name + " (" + wps.Count + "): " + sb);
                    Check(name, false, "blocked near waypoint " + p + " (" + tx.ToString("0.0") + "," + tz.ToString("0.0") + ") at (" + w.x.ToString("0.00") + "," + w.z.ToString("0.00") + ")");
                    return;
                }
            }
            Check(name, true, "end (" + w.x.ToString("0.00") + "," + w.z.ToString("0.00") + ") in " + total.ToString("0.0") + " s, " + wps.Count + " waypoints");
        }

        static void RenderShot(Camera cam, string path)
        {
            const int w = 1280, h = 720;
            var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
            rt.antiAliasing = 4;
            rt.Create();
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
            tex.Apply();
            RenderTexture.active = null;
            cam.targetTexture = null;
            File.WriteAllBytes(path, tex.EncodeToPNG());
            UnityEngine.Object.DestroyImmediate(tex);
            rt.Release();
            UnityEngine.Object.DestroyImmediate(rt);
        }
    }
}
