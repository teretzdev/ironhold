using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using UnityEngine;

namespace Ironhold
{
    // Camera modes for the IRONHOLD ring level, converted from level-viewer.mjs:
    //  - Cam:   preset cameras ([ ] to cycle, same cams as ring-viewer.config.mjs)
    //  - Orbit: drag to rotate around the current look target, wheel to zoom
    //  - Walk:  first-person walk-through with the ring collision (WASD, Shift run, drag to look)
    //
    // Also ported from the web viewer: room / door / mech labels with info cards (L toggles,
    // click a label), surface texture toggle (T), quality high/medium/low (Q) and the two fill
    // lamps per zone. Built-player extras: -ringplaytest and -ringprofile.
    //
    // All gameplay coordinates are map coordinates (+x east, +z south, same as the
    // web viewer). Unity world positions use X = -mapX; the U() helper converts.
    public class RingViewController : MonoBehaviour
    {
        public enum Mode { Cam, Orbit, Walk }

        static readonly Color BgColor = new Color32(0x07, 0x0c, 0x12, 255);

        class LabelDef
        {
            public int kind; // 0 room, 1 door, 2 mech
            public string title, sub, shortName;
            public Vector3 anchor; // map coordinates
            public float[] center; // map x, z
            public float extent;
            public float height, radius;
            public List<string> rowKeys = new List<string>();
            public List<string> rowVals = new List<string>();
        }

        RingDataJson data;
        RingCollision col;
        RingWalker walker;
        Camera cam;

        public Mode mode = Mode.Cam;
        int camIndex;
        bool customCam;
        bool dragging;
        Vector3 lastMouse;
        Rect hudRect;
        Rect cardRectPx;

        // Scripted input for the built-player play test. While scripted is true, Update
        // reads these values instead of UnityEngine.Input, so the test goes through the
        // same key, mouse, drag and scroll handlers as a real player.
        bool scripted;
        Vector3 sMouse;
        bool sMouseDown, sMouseUp;
        float sScroll;
        readonly HashSet<KeyCode> sKeyDown = new HashSet<KeyCode>();
        readonly HashSet<KeyCode> sKeyHeld = new HashSet<KeyCode>();

        // orbit state in map coordinates
        Vector3 orbitTarget;
        float orbitDist = 100f, orbitTheta = 0f, orbitPhi = 0.6f;

        float fpsSmoothed = 60f;

        // labels / info card
        List<LabelDef> labels = new List<LabelDef>();
        bool labelsOn = true;
        int selectedLabel = -1;
        Rect[] labelRectsPx = new Rect[0];
        bool[] labelVisible = new bool[0];

        // render options
        string quality = "high";
        bool texturesOn = true;
        Light sunLight;
        readonly List<Light> fillLights = new List<Light>();
        Material worldMat;
        MeshRenderer ringRenderer;

        public static Vector3 U(float x, float y, float z) { return new Vector3(-x, y, z); }
        public static Vector3 U(Vector3 v) { return new Vector3(-v.x, v.y, v.z); }
        public static Vector3 V(Vector3 u) { return new Vector3(-u.x, u.y, u.z); }
        static Color Hex(int rgb)
        {
            return new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f, 1f);
        }
        static string F(float v, int d = 1) { return v.ToString("0." + new string('0', d), CultureInfo.InvariantCulture); }

        public static int FindCam(RingDataJson d, string key)
        {
            if (d.cams != null)
                for (int i = 0; i < d.cams.Length; i++)
                    if (d.cams[i].key == key) return i;
            return 0;
        }

        public static void ApplyPreset(Camera c, RingDataJson d, CamJson def)
        {
            c.orthographic = def.ortho;
            if (def.ortho)
            {
                c.orthographicSize = def.halfH;
                c.nearClipPlane = 0.5f;
                c.farClipPlane = 1500f;
            }
            else
            {
                c.fieldOfView = def.fov;
                c.nearClipPlane = def.near;
                c.farClipPlane = def.far;
            }
            Vector3 p = U(def.pos[0], def.pos[1], def.pos[2]);
            Vector3 l = U(def.look[0], def.look[1], def.look[2]);
            Vector3 up = def.up != null && def.up.Length == 3 ? U(def.up[0], def.up[1], def.up[2]) : Vector3.up;
            c.transform.position = p;
            c.transform.rotation = Quaternion.LookRotation((l - p).normalized, up);
        }

        public static void ApplyWalkPose(Camera c, RingCollision collision, float x, float z, float yaw, float pitch)
        {
            float fy = collision.FloorAt(x, z) ?? 0f;
            c.orthographic = false;
            c.fieldOfView = 72f;
            c.nearClipPlane = 0.08f;
            c.farClipPlane = 400f;
            c.transform.position = U(x, fy + collision.eye, z);
            float cp = Mathf.Cos(pitch);
            Vector3 dir = U(-Mathf.Sin(yaw) * cp, Mathf.Sin(pitch), -Mathf.Cos(yaw) * cp);
            c.transform.rotation = Quaternion.LookRotation(dir, Vector3.up);
        }

        void Awake()
        {
            data = RingStore.Load();
            col = new RingCollision(data);
            walker = new RingWalker(col);
            cam = GetComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = BgColor;
            camIndex = FindCam(data, data.defaultCam);
            ApplyPreset(cam, data, data.cams[camIndex]);
            mode = Mode.Cam;
            hudRect = new Rect(0, 0, 430, 240);

            // scene lighting and mesh materials for the quality and texture toggles
            foreach (var l in UnityEngine.Object.FindObjectsByType<Light>(FindObjectsSortMode.None))
            {
                if (l.name == "Sun Key") sunLight = l;
                else if (l.name.StartsWith("Fill Light")) fillLights.Add(l);
            }
            var ringGo = GameObject.Find("Ring Model");
            if (ringGo != null)
            {
                ringRenderer = ringGo.GetComponent<MeshRenderer>();
                if (ringRenderer != null)
                {
                    var mats = ringRenderer.materials;
                    if (mats != null && mats.Length > 0) worldMat = mats[0];
                }
            }
            BuildLabels();
            ApplyQuality(quality);
        }

        // ------------------------------------------------------------- labels ---
        // Mech pass card text: count plus the names of the mechs that fit. mechsPass
        // is the filtered key list in the same order as data.mechs, so matching
        // keys in order resolves duplicate keys (VANGUARD-7 and VANGUARD-7 GALLERY).
        string MechPassText(string[] passKeys, MechJson[] mechs, string[] names)
        {
            if (passKeys == null) return "";
            int total = mechs != null ? mechs.Length : 0;
            string head = passKeys.Length + " of " + total + " mechs fit";
            if (passKeys.Length == 0 || mechs == null) return head;
            var list = new List<string>();
            int j = 0;
            for (int i = 0; i < mechs.Length && j < passKeys.Length; i++)
            {
                if (mechs[i] == null || mechs[i].key != passKeys[j]) continue;
                string name = names != null && i < names.Length && !string.IsNullOrEmpty(names[i]) ? names[i] : passKeys[j].ToUpperInvariant();
                list.Add(name);
                j++;
            }
            while (j < passKeys.Length) { list.Add(passKeys[j].ToUpperInvariant()); j++; }
            return list.Count > 0 ? head + ": " + string.Join(", ", list.ToArray()) : head;
        }

        void BuildLabels()
        {
            labels.Clear();
            if (data.rooms != null)
            {
                foreach (var r in data.rooms)
                {
                    if (r.center == null || r.center.Length < 2) continue;
                    var d = new LabelDef
                    {
                        kind = 0, title = r.name, sub = r.sub ?? "Area", shortName = r.name,
                        anchor = new Vector3(r.center[0], r.labelY > 0f ? r.labelY : 3.4f, r.center[1]),
                        center = r.center,
                        extent = r.radius > 0f ? r.radius : (r.size != null ? Mathf.Max(r.size[0], r.size[1]) * 0.5f : 12f),
                    };
                    d.rowKeys.Add("Area"); d.rowVals.Add(r.num.ToString());
                    d.rowKeys.Add("Centre"); d.rowVals.Add(F(r.center[0]) + ", " + F(r.center[1]) + " m");
                    d.rowKeys.Add("Ceiling"); d.rowVals.Add(F(r.ceilingY > 0f ? r.ceilingY : 6f) + " m");
                    if (r.radius > 0f) { d.rowKeys.Add("Radius"); d.rowVals.Add(F(r.radius, 2) + " m"); }
                    if (r.size != null && r.size.Length >= 2) { d.rowKeys.Add("Size"); d.rowVals.Add(F(r.size[0]) + " x " + F(r.size[1]) + " m"); }
                    d.rowKeys.Add("Floor"); d.rowVals.Add(F(r.floorY, 2) + " m");
                    if (!string.IsNullOrEmpty(r.note)) { d.rowKeys.Add("Note"); d.rowVals.Add(r.note); }
                    labels.Add(d);
                }
            }
            if (data.doors != null)
            {
                foreach (var door in data.doors)
                {
                    if (door.center == null || door.center.Length < 2) continue;
                    var d = new LabelDef
                    {
                        kind = 1, title = door.name, sub = door.kind ?? "Door",
                        shortName = !string.IsNullOrEmpty(door.shortName) ? door.shortName : door.name,
                        anchor = new Vector3(door.center[0], door.headerY + 0.45f, door.center[1]),
                        center = door.center,
                    };
                    float cw = door.width, hdr = door.headerY, ch = door.headerY;
                    string state = "open", mechPass = "", note = door.note ?? "", doorway = "";
                    bool passage = true;
                    if (data.doorClearance != null && data.doorClearance.doors != null)
                    {
                        foreach (var dc in data.doorClearance.doors)
                        {
                            if (dc.id != door.id) continue;
                            cw = dc.clearWidth; hdr = dc.headerY; ch = dc.clearHeight > 0f ? dc.clearHeight : dc.headerY;
                            state = dc.state;
                            passage = dc.passage || dc.kind != "blast door";
                            if (!string.IsNullOrEmpty(dc.note)) note = dc.note;
                            if (door.id == "blast-west") doorway = "door-2";
                            else if (door.id == "blast-east") doorway = "door-4";
                            mechPass = MechPassText(dc.mechsPass, data.mechs, data.mechNames);
                            break;
                        }
                    }
                    if (passage)
                    {
                        d.rowKeys.Add("Connects"); d.rowVals.Add((door.from ?? "?") + " / " + (door.to ?? "?"));
                        d.rowKeys.Add("Clear width"); d.rowVals.Add(F(cw, 2) + " m");
                        d.rowKeys.Add("Headroom"); d.rowVals.Add(F(ch, 2) + " m");
                        d.rowKeys.Add("State"); d.rowVals.Add(state);
                        if (!string.IsNullOrEmpty(mechPass)) { d.rowKeys.Add("Mech pass"); d.rowVals.Add(mechPass); }
                    }
                    else
                    {
                        d.rowKeys.Add("Passage"); d.rowVals.Add("none (panel only)");
                        d.rowKeys.Add("State"); d.rowVals.Add(state);
                        d.rowKeys.Add("Panel"); d.rowVals.Add("y 3.5..5.32 m");
                        d.rowKeys.Add("Arena doorway"); d.rowVals.Add(doorway);
                    }
                    if (!string.IsNullOrEmpty(note)) { d.rowKeys.Add("Note"); d.rowVals.Add(note); }
                    labels.Add(d);
                }
            }
            if (data.mechs != null)
            {
                for (int i = 0; i < data.mechs.Length; i++)
                {
                    var m = data.mechs[i];
                    string name = data.mechNames != null && i < data.mechNames.Length ? data.mechNames[i]
                        : (!string.IsNullOrEmpty(m.key) && m.key != "mech" ? m.key.ToUpperInvariant() : "MECH " + (i + 1));
                    var d = new LabelDef
                    {
                        kind = 2, title = name, sub = "Mech", shortName = name,
                        anchor = new Vector3(m.x, m.height + 0.45f, m.z),
                        center = new[] { m.x, m.z }, height = m.height, radius = m.radius,
                    };
                    d.rowKeys.Add("Position"); d.rowVals.Add(F(m.x, 2) + ", " + F(m.z, 2) + " m");
                    d.rowKeys.Add("Height"); d.rowVals.Add(F(m.height, 2) + " m");
                    d.rowKeys.Add("Width"); d.rowVals.Add(F(m.width, 2) + " m");
                    d.rowKeys.Add("Radius"); d.rowVals.Add(F(m.radius, 2) + " m");
                    d.rowKeys.Add("Parts"); d.rowVals.Add(m.parts.ToString());
                    labels.Add(d);
                }
            }
            labelRectsPx = new Rect[labels.Count];
            labelVisible = new bool[labels.Count];
        }

        void UpdateLabelScreenRects()
        {
            Vector3 mouse = MousePos();
            for (int i = 0; i < labels.Count; i++)
            {
                var def = labels[i];
                bool vis = labelsOn;
                Vector3 sp = Vector3.zero;
                if (vis)
                {
                    sp = cam.WorldToScreenPoint(U(def.anchor));
                    vis = sp.z > 0.05f && sp.x >= -20f && sp.x <= Screen.width + 20f && sp.y >= -20f && sp.y <= Screen.height + 20f;
                }
                if (vis)
                {
                    float dist = Vector3.Distance(cam.transform.position, U(def.anchor));
                    if (def.kind == 1 && dist > 75f) vis = false;
                    else if (def.kind == 2 && dist > 62f) vis = false;
                    if (vis && mode == Mode.Walk)
                    {
                        float dx = def.anchor.x - walker.x, dz = def.anchor.z - walker.z;
                        if (Mathf.Sqrt(dx * dx + dz * dz) > 70f) vis = false;
                    }
                }
                labelVisible[i] = vis;
                if (!vis) { labelRectsPx[i] = new Rect(); continue; }
                float w = Mathf.Max(46f, 8.2f * def.shortName.Length + 18f), h = 22f;
                // label text rect in GUI (scaled) space around the projected point
                float scale = Mathf.Clamp(Screen.height / 900f, 0.75f, 1.6f);
                float gx = sp.x / scale, gy = (Screen.height - sp.y) / scale;
                float pxW = w * scale, pxH = h * scale;
                float px = sp.x - pxW * 0.5f, py = Screen.height - sp.y - pxH * 0.5f;
                labelRectsPx[i] = new Rect(px, py, pxW, pxH);
                // store GUI-space centre in anchorU temporarily? keep separate arrays below
                labelGuiX[i] = gx; labelGuiY[i] = gy;
            }
        }
        float[] labelGuiX = new float[0];
        float[] labelGuiY = new float[0];

        void SelectLabel(int i)
        {
            if (i < 0 || i >= labels.Count) return;
            selectedLabel = i;
            JumpToLabel(labels[i]);
        }

        void CloseCard() { selectedLabel = -1; cardRectPx = new Rect(); }

        void JumpToLabel(LabelDef def)
        {
            float px, py, pz, lx, ly, lz;
            if (def.kind == 0)
            {
                float ext = Mathf.Max(def.extent, 8f);
                float dist = Mathf.Max(18f, ext * 1.9f);
                px = def.center[0] + 0.62f * dist; py = Mathf.Max(13f, ext * 0.95f); pz = def.center[1] + 0.78f * dist;
                lx = def.center[0]; ly = 1.4f; lz = def.center[1];
            }
            else if (def.kind == 1)
            {
                float[] fc = def.center;
                foreach (var door in data.doors) if (door.name == def.title && door.fromCenter != null) { fc = door.fromCenter; break; }
                float dx = def.center[0] - fc[0], dz = def.center[1] - fc[1];
                float len = Mathf.Sqrt(dx * dx + dz * dz);
                if (len < 1e-4f) { dx = 0f; dz = 1f; len = 1f; }
                dx /= len; dz /= len;
                px = def.center[0] + dx * 13f; py = 3.4f; pz = def.center[1] + dz * 13f;
                lx = def.center[0]; ly = 2.2f; lz = def.center[1];
            }
            else
            {
                float h = def.height > 0f ? def.height : 4f;
                float dist = Mathf.Max(8f, h * 1.75f + 3f);
                px = def.center[0] + 0.65f * dist; py = h * 0.78f; pz = def.center[1] + 0.76f * dist;
                lx = def.center[0]; ly = h * 0.48f; lz = def.center[1];
            }
            mode = Mode.Cam;
            customCam = true;
            cam.orthographic = false;
            cam.fieldOfView = 52f;
            cam.nearClipPlane = 0.1f;
            cam.farClipPlane = 900f;
            Vector3 p = U(px, py, pz), l = U(lx, ly, lz);
            cam.transform.position = p;
            cam.transform.rotation = Quaternion.LookRotation((l - p).normalized, Vector3.up);
        }

        // ---------------------------------------------------- render options ---
        void ApplyMapsToMaterial()
        {
            bool on = texturesOn && quality != "low";
            if (worldMat != null && worldMat.HasProperty("_MapsOn")) worldMat.SetFloat("_MapsOn", on ? 1f : 0f);
        }

        void ApplyQuality(string q)
        {
            quality = (q == "medium" || q == "low") ? q : "high";
            if (sunLight != null)
            {
                sunLight.shadows = quality == "high" ? LightShadows.Soft : LightShadows.None;
            }
            bool fills = quality != "low";
            foreach (var l in fillLights) if (l != null) l.enabled = fills;
            if (cam != null) cam.allowMSAA = quality != "low";
            ApplyMapsToMaterial();
        }

        void CycleQuality()
        {
            ApplyQuality(quality == "high" ? "medium" : quality == "medium" ? "low" : "high");
        }

        void ToggleTextures()
        {
            texturesOn = !texturesOn;
            ApplyMapsToMaterial();
        }

        void ToggleLabels()
        {
            labelsOn = !labelsOn;
            if (!labelsOn) CloseCard();
        }

        // ------------------------------------------------------------ start ---
        void Start()
        {
            var args = Environment.GetCommandLineArgs();
            string shot = null, uiShot = null;
            string uiLabel = "MEDBAY";
            int profileFrames = 0;
            bool playtest = false;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "-ringcam" && i + 1 < args.Length)
                {
                    camIndex = FindCam(data, args[i + 1]);
                    if (mode == Mode.Cam) { customCam = false; ApplyPreset(cam, data, data.cams[camIndex]); }
                }
                else if (args[i] == "-ringwalk" && i + 3 < args.Length)
                {
                    float wx, wz, wyaw;
                    float.TryParse(args[i + 1], NumberStyles.Float, CultureInfo.InvariantCulture, out wx);
                    float.TryParse(args[i + 2], NumberStyles.Float, CultureInfo.InvariantCulture, out wz);
                    float.TryParse(args[i + 3], NumberStyles.Float, CultureInfo.InvariantCulture, out wyaw);
                    EnterWalkAt(wx, wz, wyaw);
                }
                else if (args[i] == "-ringorbit")
                {
                    EnterOrbit();
                }
                else if (args[i] == "-ringshot" && i + 1 < args.Length)
                {
                    shot = args[i + 1];
                }
                else if (args[i] == "-ringuishot" && i + 1 < args.Length)
                {
                    uiShot = args[i + 1];
                }
                else if (args[i] == "-ringlabel" && i + 1 < args.Length)
                {
                    uiLabel = args[i + 1];
                }
                else if (args[i] == "-ringplaytest")
                {
                    playtest = true;
                }
                else if (args[i] == "-ringprofile")
                {
                    profileFrames = 240;
                    if (i + 1 < args.Length) int.TryParse(args[i + 1], out profileFrames);
                    if (profileFrames < 30) profileFrames = 240;
                }
            }
            if (playtest) StartCoroutine(RunPlaytest());
            else if (profileFrames > 0) StartCoroutine(RunProfile(profileFrames));
            else if (!string.IsNullOrEmpty(uiShot)) StartCoroutine(CaptureUI(uiShot, uiLabel));
            else if (!string.IsNullOrEmpty(shot)) StartCoroutine(CaptureAndQuit(shot));
        }

        IEnumerator CaptureAndQuit(string path)
        {
            for (int i = 0; i < 6; i++) yield return null;
            yield return new WaitForEndOfFrame();
            const int w = 1600, h = 900;
            var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
            rt.antiAliasing = 4;
            rt.Create();
            var prev = cam.targetTexture;
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
            tex.Apply();
            RenderTexture.active = null;
            cam.targetTexture = prev;
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
                File.WriteAllBytes(path, tex.EncodeToPNG());
            }
            catch (Exception e) { Debug.LogError("ringshot failed: " + e); }
            Destroy(tex);
            rt.Release();
            Destroy(rt);
            Debug.Log("RING_SHOT_SAVED " + path);
            Application.Quit(0);
        }

        // full-window capture (includes the OnGUI labels and info card)
        IEnumerator CaptureUI(string path, string labelTitle)
        {
            yield return new WaitForSecondsRealtime(0.5f);
            for (int i = 0; i < labels.Count; i++)
            {
                if (labels[i].title == labelTitle) { SelectLabel(i); break; }
            }
            yield return new WaitForSecondsRealtime(0.6f);
            yield return new WaitForEndOfFrame();
            string full = Path.GetFullPath(path);
            Directory.CreateDirectory(Path.GetDirectoryName(full));
            ScreenCapture.CaptureScreenshot(full);
            for (int i = 0; i < 120 && !File.Exists(full); i++) yield return null;
            for (int i = 0; i < 10; i++) yield return null;
            Debug.Log("RING_UISHOT_SAVED " + full + " exists=" + File.Exists(full) + " screen=" + Screen.width + "x" + Screen.height);
            Application.Quit(0);
        }

        // ------------------------------------------------- built-player test ---
        // Checks the built player through its normal Update input handlers. The test
        // feeds scripted key and mouse values (scripted = true), so the same code a
        // player uses runs: ] [ cycle cameras, O orbit, W walk, Esc back, mouse drag
        // to look, WASD / arrows / Shift to move. The room tour plans a route on the
        // ring collision grid and walks it with mouse-look steering and held W (Shift
        // run when the frame step is small enough), and visits all 14 rooms.
        IEnumerator RunPlaytest()
        {
            for (int i = 0; i < 4; i++) yield return null;
            int passed = 0, failed = 0;
            Action<string, bool, string> check = (name, ok, detail) =>
            {
                if (ok) passed++; else failed++;
                Debug.Log((ok ? "RING_PLAYTEST PASS " : "RING_PLAYTEST FAIL ") + name + " :: " + detail);
            };

            // data + labels
            int wantLabels = (data.rooms != null ? data.rooms.Length : 0) + (data.doors != null ? data.doors.Length : 0) + (data.mechs != null ? data.mechs.Length : 0);
            check("labels loaded", labels.Count == wantLabels && labels.Count >= 50,
                labels.Count + " labels (rooms+doors+mechs), " + wantLabels + " expected");
            check("fill lights found", fillLights.Count == (data.fillLights != null ? data.fillLights.Length : 0) && fillLights.Count == 28,
                fillLights.Count + " fill lights");
            check("sun light found", sunLight != null, sunLight != null ? sunLight.name : "missing");
            check("world material found", worldMat != null && worldMat.HasProperty("_MapsOn"), worldMat != null ? worldMat.shader.name : "missing");

            // scripted input through Update starts here
            scripted = true;
            yield return null;

            // camera switching with the [ and ] keys
            int nCams = data.cams.Length;
            int c0 = camIndex;
            yield return ScriptTap(KeyCode.RightBracket);
            int c1 = (c0 + 1) % nCams;
            check("cam next with ] key", camIndex == c1 && mode == Mode.Cam && PresetApplied(data.cams[c1]),
                "cam " + c0 + " -> " + camIndex + " (" + data.cams[camIndex].key + "), preset applied");
            yield return ScriptTap(KeyCode.LeftBracket);
            check("cam prev with [ key", camIndex == c0 && mode == Mode.Cam && PresetApplied(data.cams[c0]),
                "cam back to " + camIndex + " (" + data.cams[c0].key + "), preset applied");

            bool allForward = true;
            int applied = 0;
            for (int i = 0; i < nCams; i++)
            {
                yield return ScriptTap(KeyCode.RightBracket);
                int expect = (c0 + i + 1) % nCams;
                if (camIndex == expect && mode == Mode.Cam && PresetApplied(data.cams[expect])) applied++;
                else { allForward = false; break; }
            }
            check("] key cycles all cameras", allForward && applied == nCams && camIndex == c0,
                applied + " of " + nCams + " camera presets applied in order");

            bool allBack = true;
            int backApplied = 0;
            for (int i = 0; i < nCams; i++)
            {
                yield return ScriptTap(KeyCode.LeftBracket);
                int expect = ((c0 - i - 1) % nCams + nCams) % nCams;
                if (camIndex == expect && mode == Mode.Cam && PresetApplied(data.cams[expect])) backApplied++;
                else { allBack = false; break; }
            }
            check("[ key cycles all cameras", allBack && backApplied == nCams && camIndex == c0,
                backApplied + " of " + nCams + " camera presets applied backwards");

            UpdateLabelScreenRects();
            int visibleNow = 0;
            for (int i = 0; i < labels.Count; i++) if (labelVisible[i]) visibleNow++;
            check("labels projected in overview", visibleNow >= 8, visibleNow + " of " + labels.Count + " labels on screen " + Screen.width + "x" + Screen.height);

            // label keys, card and jump view
            yield return ScriptTap(KeyCode.L);
            check("L key labels off", !labelsOn && selectedLabel < 0, "off");
            yield return ScriptTap(KeyCode.L);
            check("L key labels on", labelsOn, "on");
            int medLabel = -1;
            for (int i = 0; i < labels.Count; i++) if (labels[i].kind == 0 && labels[i].title == "MEDBAY") { medLabel = i; break; }
            check("medbay label found", medLabel >= 0, medLabel >= 0 ? labels[medLabel].title : "missing");
            if (medLabel >= 0)
            {
                SelectLabel(medLabel);
                check("label card open", selectedLabel == medLabel && customCam && cam.fieldOfView == 52f,
                    "title " + labels[medLabel].title + ", fov " + cam.fieldOfView);
                UpdateLabelScreenRects();
                var mr = labelRectsPx[medLabel];
                check("label projection at medbay", labelVisible[medLabel] && mr.width > 10f && mr.xMin >= -5f && mr.xMax <= Screen.width + 5f && mr.yMin >= -5f && mr.yMax <= Screen.height + 5f,
                    "medbay rect " + F(mr.x, 0) + "," + F(mr.y, 0) + " " + F(mr.width, 0) + "x" + F(mr.height, 0) + " on " + Screen.width + "x" + Screen.height);
                CloseCard();
                check("label card closed", selectedLabel < 0, "closed");
            }
            int doorLabel = -1;
            for (int i = 0; i < labels.Count; i++) if (labels[i].kind == 1 && labels[i].title.StartsWith("Door 9")) { doorLabel = i; break; }
            string doorMechText = "";
            if (doorLabel >= 0)
                for (int i = 0; i < labels[doorLabel].rowKeys.Count; i++)
                    if (labels[doorLabel].rowKeys[i] == "Mech pass") doorMechText = labels[doorLabel].rowVals[i];
            check("door card lists mech names",
                doorLabel >= 0 && doorMechText.StartsWith("7 of 18 mechs fit: ") && doorMechText.Contains("IRONHOLD CHAMPION") &&
                doorMechText.Contains("VANGUARD-7 (GALLERY)") && doorMechText.Contains("STAGED FRAME A (SAW FIEND)") && doorMechText.Contains("STAGED FRAME B (FIRESTORM)"),
                doorMechText);

            // quality + textures
            ApplyQuality("high");
            bool highOk = sunLight != null && sunLight.shadows == LightShadows.Soft && fillLights.TrueForAll(l => l.enabled) && worldMat.GetFloat("_MapsOn") > 0.5f;
            check("quality high", highOk, "shadows soft, fills on, maps on");
            CycleQuality();
            bool medOk = quality == "medium" && sunLight.shadows == LightShadows.None && fillLights.TrueForAll(l => l.enabled);
            check("quality medium", medOk, "shadows off, fills on");
            CycleQuality();
            bool lowOk = quality == "low" && sunLight.shadows == LightShadows.None && fillLights.TrueForAll(l => !l.enabled) && worldMat.GetFloat("_MapsOn") < 0.5f;
            check("quality low", lowOk, "shadows off, fills off, maps off");
            CycleQuality();
            check("quality back to high", quality == "high", quality);
            ToggleTextures();
            bool texOff = worldMat.GetFloat("_MapsOn") < 0.5f;
            ToggleTextures();
            bool texOn = worldMat.GetFloat("_MapsOn") > 0.5f;
            check("texture toggle", texOff && texOn, "off then on");

            // labels off for the mouse drag, orbit and walk tests
            yield return ScriptTap(KeyCode.L);
            check("labels off before mouse tests", !labelsOn, "off");

            // orbit: O key, mouse drag, wheel, Esc
            yield return ScriptTap(KeyCode.O);
            check("O key enters orbit", mode == Mode.Orbit && !cam.orthographic, "mode " + mode);
            float oTheta = orbitTheta, oPhi = orbitPhi, oDist = orbitDist;
            Vector3 oPos = cam.transform.position;
            yield return ScriptDragStart();
            sMouse += new Vector3(60f, -25f, 0f);
            yield return null;
            check("orbit mouse drag rotates the camera",
                Mathf.Abs(orbitTheta - oTheta) > 0.05f && Mathf.Abs(orbitPhi - oPhi) > 0.02f && Vector3.Distance(cam.transform.position, oPos) > 1f,
                "theta " + F(oTheta, 2) + " -> " + F(orbitTheta, 2) + ", phi " + F(oPhi, 2) + " -> " + F(orbitPhi, 2) + " rad, cam moved " + F(Vector3.Distance(cam.transform.position, oPos), 1) + " m");
            float od = orbitDist;
            sScroll = 1f;
            yield return null;
            check("orbit mouse wheel zooms", Mathf.Abs(orbitDist - od) > 0.5f, "dist " + F(od, 1) + " -> " + F(orbitDist, 1) + " m");
            sMouseUp = true;
            yield return null;
            yield return ScriptTap(KeyCode.Escape);
            check("Esc exits orbit to camera preset", mode == Mode.Cam && !customCam && PresetApplied(data.cams[camIndex]),
                "mode " + mode + ", cam " + data.cams[camIndex].key + " preset applied");

            // walk: W key, mouse look, pitch clamp
            yield return ScriptTap(KeyCode.W);
            float eyeH = cam.transform.position.y;
            float wantEye = (col.FloorAt(walker.x, walker.z) ?? 0f) + col.eye;
            check("W key enters walk at spawn",
                mode == Mode.Walk && Mathf.Abs(walker.x - data.spawn.x) < 0.01f && Mathf.Abs(walker.z - data.spawn.z) < 0.01f && Mathf.Abs(eyeH - wantEye) < 0.02f,
                "at (" + F(walker.x, 2) + "," + F(walker.z, 2) + ") eye " + F(eyeH, 2) + " m, yaw " + F(walker.yaw, 2));

            yield return ScriptDragStart();
            float yaw0 = walker.yaw, pitch0 = walker.pitch;
            sMouse += new Vector3(100f, 40f, 0f);
            yield return null;
            float expYaw = yaw0 - 100f * 0.0032f;   // RingWalker.Look: yaw -= dx * 0.0032
            float expPitch = Mathf.Clamp(pitch0 + 40f * 0.0032f, -1.45f, 1.45f);
            bool lookOk = Mathf.Abs(Mathf.DeltaAngle(walker.yaw * Mathf.Rad2Deg, expYaw * Mathf.Rad2Deg)) < 0.01f && Mathf.Abs(walker.pitch - expPitch) < 0.005f;
            float cpv = Mathf.Cos(walker.pitch);
            Vector3 lookDir = U(-Mathf.Sin(walker.yaw) * cpv, Mathf.Sin(walker.pitch), -Mathf.Cos(walker.yaw) * cpv);
            float rotErr = Vector3.Angle(cam.transform.forward, lookDir);
            float camYErr = Mathf.Abs(cam.transform.position.y - ((col.FloorAt(walker.x, walker.z) ?? 0f) + col.eye));
            check("walk mouse look drag turns and tilts the camera", lookOk && rotErr < 0.2f && camYErr < 0.02f,
                "yaw " + F(yaw0, 2) + " -> " + F(walker.yaw, 2) + ", pitch " + F(pitch0, 3) + " -> " + F(walker.pitch, 3) + " rad, camera error " + F(rotErr, 2) + " deg, eye " + F(cam.transform.position.y, 2) + " m");

            sMouseUp = true;
            yield return null;
            float yaw1 = walker.yaw, pitch1 = walker.pitch;
            sMouse += new Vector3(80f, 20f, 0f);
            yield return null;
            check("walk mouse move without drag does not turn", Mathf.Abs(walker.yaw - yaw1) < 1e-4f && Mathf.Abs(walker.pitch - pitch1) < 1e-4f,
                "yaw " + F(walker.yaw, 2) + ", pitch " + F(walker.pitch, 3) + " unchanged");

            yield return ScriptDragStart();
            sMouse += new Vector3(0f, 500f, 0f);
            yield return null;
            check("walk mouse look pitch clamp", Mathf.Abs(walker.pitch - 1.45f) < 0.01f, "pitch " + F(walker.pitch, 3) + " rad (limit 1.45)");
            sMouseUp = true;
            yield return null;
            walker.yaw = data.spawn.yaw; walker.pitch = 0f;   // reset the pose for the key-move and room tests
            dragging = false;

            // WASD, arrow keys and Shift through Update (0.5 s of game time each)
            Time.timeScale = 8f;
            EnterWalkAt(data.spawn.x, data.spawn.z, 0f);   // test setup: at spawn, facing -z
            float sx0 = walker.x, sz0 = walker.z;
            yield return HoldKeysFor(0.5f, KeyCode.W);
            float walkDist = Mathf.Sqrt((walker.x - sx0) * (walker.x - sx0) + (walker.z - sz0) * (walker.z - sz0));
            bool fwdOk = (sz0 - walker.z) > 1.5f && Mathf.Abs(walker.x - sx0) < 0.05f;
            EnterWalkAt(data.spawn.x, data.spawn.z, 0f);
            yield return HoldKeysFor(0.5f, KeyCode.LeftShift, KeyCode.W);
            float runDist = Mathf.Sqrt((walker.x - sx0) * (walker.x - sx0) + (walker.z - sz0) * (walker.z - sz0));
            EnterWalkAt(data.spawn.x, data.spawn.z, 0f);
            yield return HoldKeysFor(0.5f, KeyCode.S);
            bool sOk = (walker.z - sz0) > 1.5f && Mathf.Abs(walker.x - sx0) < 0.05f;
            EnterWalkAt(data.spawn.x, data.spawn.z, 0f);
            yield return HoldKeysFor(0.5f, KeyCode.D);
            float dStrafe = walker.x - sx0;
            bool dOk = dStrafe > 1.5f && Mathf.Abs(walker.z - sz0) < 0.05f;
            EnterWalkAt(data.spawn.x, data.spawn.z, 0f);
            yield return HoldKeysFor(0.5f, KeyCode.A);
            float aStrafe = sx0 - walker.x;
            bool aOk = aStrafe > 1.5f && Mathf.Abs(walker.z - sz0) < 0.05f;
            EnterWalkAt(data.spawn.x, data.spawn.z, 0f);
            yield return HoldKeysFor(0.5f, KeyCode.LeftArrow);
            float leftTurn = walker.yaw * Mathf.Rad2Deg;
            bool leftOk = leftTurn > 30f && Mathf.Abs(walker.x - sx0) < 0.01f && Mathf.Abs(walker.z - sz0) < 0.01f;
            EnterWalkAt(data.spawn.x, data.spawn.z, 0f);
            yield return HoldKeysFor(0.5f, KeyCode.RightArrow);
            float rightTurn = walker.yaw * Mathf.Rad2Deg;
            bool rightOk = rightTurn < -30f && Mathf.Abs(walker.x - sx0) < 0.01f && Mathf.Abs(walker.z - sz0) < 0.01f;
            float runRatio = walkDist > 0.01f ? runDist / walkDist : 0f;
            check("WASD, arrow keys and Shift move the walker",
                fwdOk && sOk && dOk && aOk && leftOk && rightOk && runRatio > 1.8f && runRatio < 2.2f,
                "W " + F(walkDist, 2) + " m, S ok " + sOk + ", D " + F(dStrafe, 2) + " m, A " + F(aStrafe, 2) + " m, LeftArrow " + F(leftTurn, 0) + " deg, RightArrow " + F(rightTurn, 0) + " deg, Shift+W " + F(runDist, 2) + " m (" + F(runRatio, 2) + "x)");

            // walk into every room: plan on the collision grid, steer with mouse drag, hold W
            string[] tour = {
                "THE PIT", "GALLERY & MECH DISPLAY", "PRACTICE LANE", "WAREHOUSE", "STAFF BARRACKS",
                "MESS HALL", "MEDBAY", "COMMAND OFFICE", "ARENA DOORS", "STAGING HALL & CRANES",
                "BAY RING & BELT", "CONSTRUCTION WORK AREA", "ARMORY WORKSHOP & VAULT", "MAINTENANCE WORK AREA",
            };
            EnterWalkAt(data.spawn.x, data.spawn.z, data.spawn.yaw);
            var router = new RingRouter(col);
            var visited = new HashSet<string>();
            string startRoom = col.RoomNameAt(walker.x, walker.z);
            if (!string.IsNullOrEmpty(startRoom)) visited.Add(startRoom);
            int roomsReached = 0;
            float tourStart = Time.realtimeSinceStartup;
            for (int leg = 0; leg < tour.Length; leg++)
            {
                string room = tour[leg];
                Vector2 target;
                string tdetail;
                if (!router.RoomTarget(room, out target, out tdetail))
                {
                    check("walk into " + room, false, "no room target: " + tdetail);
                    continue;
                }
                var route = new List<Vector2>();
                if (!router.Plan(walker.x, walker.z, target.x, target.y, route))
                {
                    check("walk into " + room, false, "no route from (" + F(walker.x, 1) + "," + F(walker.z, 1) + ") to target (" + F(target.x, 1) + "," + F(target.y, 1) + ")");
                    continue;
                }
                int wp = 0;
                float legTime = 0f;
                string legWhy = "";
                while (wp < route.Count)
                {
                    float tx = route[wp].x, tz = route[wp].y;
                    float dx = tx - walker.x, dz = tz - walker.z;
                    float dist = Mathf.Sqrt(dx * dx + dz * dz);
                    if (dist <= 0.30f) { wp++; continue; }
                    float dtSim = Mathf.Min(0.1f, Time.deltaTime);
                    if (dtSim <= 0f) dtSim = 0.016f;
                    // about 0.05 s of game time per frame: small steps, fast wall time
                    Time.timeScale = Mathf.Clamp(0.05f / Mathf.Max(0.0005f, Time.unscaledDeltaTime), 1f, 8f);
                    float desired = Mathf.Atan2(-dx, -dz);
                    float delta = Mathf.DeltaAngle(walker.yaw * Mathf.Rad2Deg, desired * Mathf.Rad2Deg) * Mathf.Deg2Rad;
                    if (Mathf.Abs(delta) > 0.02f)
                    {
                        // turn in place with a mouse drag (no walking while turning)
                        sKeyHeld.Clear();
                        if (!dragging) yield return ScriptDragStart();
                        float rad = Mathf.Clamp(delta, -0.288f, 0.288f);   // at most 90 px of drag per frame
                        float dxPix = -rad / 0.0032f;
                        Vector3 nextMouse = sMouse + new Vector3(dxPix, 0f, 0f);
                        if (nextMouse.x < 8f || nextMouse.x > Screen.width - 8f)
                        {
                            // lift the drag, move the mouse back, then press again
                            sMouseUp = true;
                            yield return null;
                            sMouse = DragSpot();
                            yield return null;
                            sMouseDown = true;
                            yield return null;
                        }
                        else
                        {
                            sMouse = nextMouse;
                            yield return null;
                        }
                    }
                    else
                    {
                        sKeyHeld.Clear();
                        sKeyHeld.Add(KeyCode.W);
                        if (8f * dtSim <= 0.42f) sKeyHeld.Add(KeyCode.LeftShift);
                        yield return null;
                    }
                    string rm = col.RoomNameAt(walker.x, walker.z);
                    if (!string.IsNullOrEmpty(rm)) visited.Add(rm);
                    legTime += Mathf.Min(0.1f, Time.deltaTime);
                    if (legTime > 150f)
                    {
                        legWhy = "timeout at (" + F(walker.x, 1) + "," + F(walker.z, 1) + ") waypoint " + wp + "/" + route.Count;
                        break;
                    }
                }
                sKeyHeld.Clear();
                string endRoom = col.RoomNameAt(walker.x, walker.z);
                if (!string.IsNullOrEmpty(endRoom)) visited.Add(endRoom);
                bool legOk = wp >= route.Count && endRoom == room;
                if (legOk) roomsReached++;
                if (!legOk && legWhy.Length == 0)
                    legWhy = "stopped in " + (endRoom ?? "corridor") + " at (" + F(walker.x, 1) + "," + F(walker.z, 1) + ") waypoint " + wp + "/" + route.Count;
                check("walk into " + room, legOk,
                    legOk ? "reached (" + F(walker.x, 1) + "," + F(walker.z, 1) + ") floor " + F(walker.y, 2) + " m in " + F(legTime, 1) + " s, " + route.Count + " waypoints"
                          : legWhy);
            }
            sKeyHeld.Clear();
            dragging = false;
            Time.timeScale = 1f;
            float tourWall = Time.realtimeSinceStartup - tourStart;
            var missingRooms = new List<string>();
            if (data.rooms != null)
                foreach (var r in data.rooms) if (!visited.Contains(r.name)) missingRooms.Add(r.name);
            int totalRooms = data.rooms != null ? data.rooms.Length : 0;
            check("walked into all " + totalRooms + " rooms", missingRooms.Count == 0 && roomsReached == tour.Length && visited.Count == totalRooms,
                "visited " + visited.Count + " of " + totalRooms + " rooms, " + roomsReached + "/" + tour.Length + " legs reached in " + F(tourWall, 1) + " s (router " + router.Cells + " cells, planning radius " + F(router.PlanRadius, 2) + " m)" +
                (missingRooms.Count > 0 ? ", missing: " + string.Join(", ", missingRooms.ToArray()) : ""));

            // entrance stairs and wall / glass stops with fresh walkers
            {
                var w = new RingWalker(col);
                EnterWalkAt(0f, 12f, 0f);
                bool stairStart = w.Set(0f, 12f, 0f) && WalkWalker(w, new[] { new Vector2(0f, 25f), new Vector2(0f, 29.0f) });
                float fy = col.FloorAt(w.x, w.z) ?? 99f;
                check("playtest stairs floor", stairStart && Mathf.Abs(fy - (-0.55f)) < 0.02f, "at (" + F(w.x, 2) + "," + F(w.z, 2) + ") floor " + F(fy, 2));
                w.yaw = Mathf.PI;
                for (int i = 0; i < 120; i++) w.Step(1f / 60f, 1f, 0f, 0f, false);
                check("playtest stairs bottom stop", w.z > 29.6f && w.z <= 30.01f && !col.CanStand(w.x, 30.2f), "stopped at z=" + F(w.z, 2));

                var w2 = new RingWalker(col);
                w2.Set(15f, -10f, -Mathf.PI * 0.5f);
                for (int i = 0; i < 150; i++) w2.Step(1f / 60f, 1f, 0f, 0f, false);
                check("playtest pit wall stop", w2.x > 18.8f && w2.x < 19.8f && !col.CanStand(w2.x + 0.25f, w2.z), "stopped at x=" + F(w2.x, 2));

                var w3 = new RingWalker(col);
                bool gStart = w3.Set(-29.5f, -1.5f, 0f);
                for (int i = 0; i < 120; i++) w3.Step(1f / 60f, 1f, 0f, 0f, false);
                check("playtest glass stop", gStart && w3.z < -2.9f && w3.z > -3.5f && !col.CanStand(w3.x, w3.z - 0.05f), "stopped at z=" + F(w3.z, 2));
            }

            // arena blast panels are parked open on the wall, not passages; the arena doorways are door-2 and door-4
            {
                bool centresBlocked = !col.CanStand(25f, 0f) && !col.CanStand(70f, 0f);
                bool parked = data.doorClearance != null && data.doorClearance.doors != null;
                int d2 = -1, d4 = -1;
                if (parked)
                {
                    int blastCount = 0;
                    foreach (var dc in data.doorClearance.doors)
                    {
                        if (dc.kind == "blast door")
                        {
                            blastCount++;
                            if (dc.passage || dc.walkerFits || dc.clearWidth != 0f || (dc.mechsPass != null && dc.mechsPass.Length != 0)) parked = false;
                        }
                        if (dc.id == "door-2") d2 = dc.mechsPass != null ? dc.mechsPass.Length : -1;
                        if (dc.id == "door-4") d4 = dc.mechsPass != null ? dc.mechsPass.Length : -1;
                    }
                    if (blastCount != 2) parked = false;
                }
                check("arena blast panels parked, mechs use door 2 / door 4", centresBlocked && parked && d2 == 7 && d4 == 7,
                    "panel centres blocked, door-2 fits " + d2 + " mechs, door-4 fits " + d4);
            }

            // walk-cycle / renderer check
            yield return new WaitForEndOfFrame();
            check("playtest camera at walker", mode == Mode.Walk && cam.transform.position.y > 1.5f && Mathf.Abs(cam.transform.position.x + walker.x) < 0.05f && Mathf.Abs(cam.transform.position.z - walker.z) < 0.05f,
                "cam (" + F(cam.transform.position.x, 2) + "," + F(cam.transform.position.z, 2) + ") walker (" + F(walker.x, 2) + "," + F(walker.z, 2) + "), mode " + mode);

            scripted = false;
            Time.timeScale = 1f;
            sKeyHeld.Clear();
            sKeyDown.Clear();
            Debug.Log("RING_PLAYTEST_RESULT " + (failed == 0 ? "PASS" : "FAIL") + " passed=" + passed + " failed=" + failed);
            Application.Quit(failed == 0 ? 0 : 1);
        }

        // Test helpers: scripted keys, drag start, key hold and camera preset check.
        IEnumerator ScriptTap(KeyCode k)
        {
            sKeyDown.Add(k);
            yield return null;
        }

        // Point just below the HUD panel: a left click there starts a drag and not a label or button.
        Vector3 DragSpot()
        {
            return new Vector3(Screen.width * 0.5f, Mathf.Max(8f, Screen.height - hudRect.height - 12f), 0f);
        }

        IEnumerator ScriptDragStart()
        {
            sMouse = DragSpot();
            yield return null;   // Update records lastMouse at this point
            sMouseDown = true;
            yield return null;   // Update starts dragging with zero mouse delta
        }

        float keyElapsed;
        IEnumerator HoldKeysFor(float seconds, params KeyCode[] keys)
        {
            sKeyHeld.Clear();
            foreach (var k in keys) sKeyHeld.Add(k);
            keyElapsed = 0f;
            int guard = 0;
            while (keyElapsed < seconds && guard++ < 100000)
            {
                yield return null;
                keyElapsed += Mathf.Min(0.1f, Time.deltaTime);
            }
            sKeyHeld.Clear();
            yield return null;
        }

        bool PresetApplied(CamJson def)
        {
            Vector3 p = U(def.pos[0], def.pos[1], def.pos[2]);
            Vector3 l = U(def.look[0], def.look[1], def.look[2]);
            Vector3 up = def.up != null && def.up.Length == 3 ? U(def.up[0], def.up[1], def.up[2]) : Vector3.up;
            float posErr = Vector3.Distance(cam.transform.position, p);
            float rotErr = Quaternion.Angle(cam.transform.rotation, Quaternion.LookRotation((l - p).normalized, up));
            bool sizeOk = def.ortho ? Mathf.Abs(cam.orthographicSize - def.halfH) < 0.01f : Mathf.Abs(cam.fieldOfView - def.fov) < 0.01f;
            return posErr < 0.01f && rotErr < 0.1f && cam.orthographic == def.ortho && sizeOk;
        }

        bool WalkWalker(RingWalker w, Vector2[] waypoints)
        {
            float dt = 1f / 120f;
            for (int p = 0; p < waypoints.Length; p++)
            {
                float tx = waypoints[p].x, tz = waypoints[p].y;
                bool reached = false;
                float t = 0f;
                float tol = p == waypoints.Length - 1 ? 0.4f : 0.05f;
                for (; t < 120f; t += dt)
                {
                    float dx = tx - w.x, dz = tz - w.z;
                    if (Mathf.Sqrt(dx * dx + dz * dz) <= tol) { reached = true; break; }
                    w.yaw = Mathf.Atan2(-dx, -dz);
                    w.Step(dt, 1f, 0f, 0f, false);
                }
                if (!reached)
                {
                    Debug.Log("RING_PLAYTEST_ROUTE blocked near waypoint " + p + " (" + F(tx) + "," + F(tz) + ") at (" + F(w.x, 2) + "," + F(w.z, 2) + ")");
                    return false;
                }
            }
            return true;
        }

        // ----------------------------------------------------- frame profile ---
        IEnumerator RunProfile(int frames)
        {
            QualitySettings.vSyncCount = 0;
            Application.targetFrameRate = -1;
            for (int i = 0; i < 30; i++) yield return null;

            yield return ProfileView("overview", frames);

            mode = Mode.Cam;
            customCam = false;
            ApplyPreset(cam, data, data.cams[camIndex]);
            yield return null;
            // second pass: first-person view at the bay ring
            ApplyWalkPose(cam, col, 2.5f, -47.5f, Mathf.PI * 0.5f, 0f);
            yield return ProfileView("walk-ring", frames);

            Application.Quit(0);
        }

        IEnumerator ProfileView(string name, int frames)
        {
            var sw = new System.Diagnostics.Stopwatch();
            var times = new float[frames];
            for (int i = 0; i < 10; i++) yield return null;
            sw.Start();
            for (int i = 0; i < frames; i++)
            {
                float t0 = sw.ElapsedTicks * 1000f / System.Diagnostics.Stopwatch.Frequency;
                yield return null;
                float t1 = sw.ElapsedTicks * 1000f / System.Diagnostics.Stopwatch.Frequency;
                times[i] = t1 - t0;
            }
            sw.Stop();
            float sum = 0f, max = 0f;
            foreach (float t in times) { sum += t; if (t > max) max = t; }
            var sorted = (float[])times.Clone();
            Array.Sort(sorted);
            float p95 = sorted[Mathf.Clamp(Mathf.FloorToInt(sorted.Length * 0.95f), 0, sorted.Length - 1)];
            float avg = sum / frames;
            Debug.Log("RING_PROFILE cam=" + name + " frames=" + frames + " avg_ms=" + F(avg, 2) + " p95_ms=" + F(p95, 2) +
                      " max_ms=" + F(max, 2) + " fps=" + F(avg > 0f ? 1000f / avg : 0f, 1) +
                      " resolution=" + Screen.width + "x" + Screen.height + " quality=" + quality);
        }

        // ------------------------------------------------------------ camera ---
        public void EnterWalkAt(float x, float z, float yaw)
        {
            if (!walker.Set(x, z, yaw)) walker.Enter();
            else { walker.pitch = 0f; walker.y = col.FloorAt(x, z) ?? 0f; }
            mode = Mode.Walk;
            customCam = false;
            CloseCard();
            ApplyWalkPose(cam, col, walker.x, walker.z, walker.yaw, walker.pitch);
        }

        void EnterWalk()
        {
            walker.Enter();
            mode = Mode.Walk;
            customCam = false;
            CloseCard();
            ApplyWalkPose(cam, col, walker.x, walker.z, walker.yaw, walker.pitch);
        }

        void ExitToCam()
        {
            mode = Mode.Cam;
            customCam = false;
            ApplyPreset(cam, data, data.cams[camIndex]);
        }

        void EnterOrbit()
        {
            Vector3 from = V(cam.transform.position);
            Vector3 target;
            if (mode == Mode.Walk)
            {
                Vector3 f = new Vector3(-Mathf.Sin(walker.yaw), 0f, -Mathf.Cos(walker.yaw));
                target = new Vector3(walker.x, walker.y + col.eye, walker.z) + f * 10f;
            }
            else
            {
                var def = data.cams[camIndex];
                target = new Vector3(def.look[0], def.look[1], def.look[2]);
            }
            Vector3 off = from - target;
            float len = off.magnitude;
            orbitTarget = target;
            orbitDist = Mathf.Clamp(len, 2f, 300f);
            orbitTheta = Mathf.Atan2(off.x, off.z);
            orbitPhi = Mathf.Clamp(Mathf.Asin(Mathf.Clamp(off.y / (len > 1e-6f ? len : 1f), -1f, 1f)), 0.03f, 1.52f);
            mode = Mode.Orbit;
            customCam = false;
            UpdateOrbitCamera();
        }

        void UpdateOrbitCamera()
        {
            if (mode != Mode.Orbit) return;
            float cp = Mathf.Cos(orbitPhi);
            float px = orbitTarget.x + orbitDist * cp * Mathf.Sin(orbitTheta);
            float py = orbitTarget.y + orbitDist * Mathf.Sin(orbitPhi);
            float pz = orbitTarget.z + orbitDist * cp * Mathf.Cos(orbitTheta);
            Vector3 p = U(px, py, pz);
            Vector3 t = U(orbitTarget.x, orbitTarget.y, orbitTarget.z);
            cam.orthographic = false;
            cam.fieldOfView = 60f;
            cam.nearClipPlane = 0.1f;
            cam.farClipPlane = 1500f;
            cam.transform.position = p;
            cam.transform.rotation = Quaternion.LookRotation((t - p).normalized, U(0f, 0f, -1f));
        }

        void CycleCam(int dir)
        {
            int n = data.cams.Length;
            camIndex = ((camIndex + dir) % n + n) % n;
            mode = Mode.Cam;
            customCam = false;
            ApplyPreset(cam, data, data.cams[camIndex]);
        }

        bool IsOverHud(Vector3 mouse)
        {
            float my = Screen.height - mouse.y;
            if (hudRect.width > 0 && my < hudRect.height && mouse.x < hudRect.width) return true;
            if (cardRectPx.width > 0 && cardRectPx.Contains(new Vector2(mouse.x, Screen.height - mouse.y))) return true;
            return false;
        }

        bool LabelHit(Vector3 mouse, out int index)
        {
            index = -1;
            if (!labelsOn) return false;
            float my = Screen.height - mouse.y;
            var mp = new Vector2(mouse.x, my);
            for (int i = 0; i < labels.Count; i++)
            {
                if (!labelVisible[i]) continue;
                if (labelRectsPx[i].Contains(mp)) { index = i; return true; }
            }
            return false;
        }

        // Input helpers: real UnityEngine.Input, or scripted values set by RunPlaytest.
        bool KeyDown(KeyCode k) { return scripted ? sKeyDown.Contains(k) : Input.GetKeyDown(k); }
        bool KeyHeld(KeyCode k) { return scripted ? sKeyHeld.Contains(k) : Input.GetKey(k); }
        Vector3 MousePos() { return scripted ? sMouse : Input.mousePosition; }
        bool MouseDown() { return scripted ? sMouseDown : Input.GetMouseButtonDown(0); }
        bool MouseUp() { return scripted ? sMouseUp : Input.GetMouseButtonUp(0); }
        float ScrollY() { return scripted ? sScroll : Input.mouseScrollDelta.y; }

        void Update()
        {
            if (data == null) return;
            float dt = Mathf.Min(0.1f, Time.deltaTime);
            if (dt > 0f) fpsSmoothed = Mathf.Lerp(fpsSmoothed, 1f / dt, 0.05f);
            if (labelGuiX.Length != labels.Count) { labelGuiX = new float[labels.Count]; labelGuiY = new float[labels.Count]; }

            if (KeyDown(KeyCode.Escape))
            {
                if (selectedLabel >= 0) CloseCard();
                else if (mode != Mode.Cam) ExitToCam();
            }
            if (KeyDown(KeyCode.LeftBracket)) CycleCam(-1);
            if (KeyDown(KeyCode.RightBracket)) CycleCam(1);
            if (KeyDown(KeyCode.O))
            {
                if (mode == Mode.Orbit) ExitToCam(); else EnterOrbit();
            }
            if (KeyDown(KeyCode.W) && mode != Mode.Walk) EnterWalk();
            if (KeyDown(KeyCode.L)) ToggleLabels();
            if (KeyDown(KeyCode.T)) ToggleTextures();
            if (KeyDown(KeyCode.Q)) CycleQuality();

            // label projection + click / drag handling
            UpdateLabelScreenRects();
            Vector3 mouse = MousePos();
            bool overHud = IsOverHud(mouse);
            if (MouseDown() && !overHud)
            {
                int hitIdx;
                if (LabelHit(mouse, out hitIdx))
                {
                    SelectLabel(hitIdx);
                }
                else
                {
                    dragging = true;
                    if (selectedLabel >= 0) CloseCard();
                }
            }
            if (MouseUp()) dragging = false;
            Vector3 delta = mouse - lastMouse;
            lastMouse = mouse;

            if (dragging)
            {
                if (mode == Mode.Walk)
                {
                    walker.Look(delta.x, delta.y);
                }
                else if (mode == Mode.Orbit)
                {
                    orbitTheta -= delta.x * 0.005f;
                    orbitPhi = Mathf.Clamp(orbitPhi - delta.y * 0.005f, 0.03f, 1.52f);
                }
            }
            if (mode == Mode.Orbit)
            {
                float scroll = ScrollY();
                if (Mathf.Abs(scroll) > 1e-4f)
                    orbitDist = Mathf.Clamp(orbitDist * Mathf.Exp(scroll * 0.12f), 2f, 300f);
                UpdateOrbitCamera();
            }

            if (mode == Mode.Walk)
            {
                float f = 0f, s = 0f, turn = 0f;
                if (KeyHeld(KeyCode.W) || KeyHeld(KeyCode.UpArrow)) f += 1f;
                if (KeyHeld(KeyCode.S) || KeyHeld(KeyCode.DownArrow)) f -= 1f;
                if (KeyHeld(KeyCode.D)) s += 1f;
                if (KeyHeld(KeyCode.A)) s -= 1f;
                if (KeyHeld(KeyCode.LeftArrow)) turn += 1f;
                if (KeyHeld(KeyCode.RightArrow)) turn -= 1f;
                bool run = KeyHeld(KeyCode.LeftShift) || KeyHeld(KeyCode.RightShift);
                walker.Step(dt, f, s, turn, run);
                ApplyWalkPose(cam, col, walker.x, walker.z, walker.yaw, walker.pitch);
            }

            if (scripted)
            {
                sKeyDown.Clear();
                sMouseDown = false;
                sMouseUp = false;
                sScroll = 0f;
            }
        }

        // --------------------------------------------------------------- HUD ---
        void OnGUI()
        {
            if (data == null) return;
            float scale = Mathf.Clamp(Screen.height / 900f, 0.75f, 1.6f);
            Matrix4x4 old = GUI.matrix;
            GUI.matrix = Matrix4x4.Scale(new Vector3(scale, scale, 1f));

            var title = new GUIStyle(GUI.skin.label) { fontSize = 15, fontStyle = FontStyle.Bold };
            title.normal.textColor = new Color(1f, 0.81f, 0.42f);
            var sub = new GUIStyle(GUI.skin.label) { fontSize = 11 };
            sub.normal.textColor = new Color(0.72f, 0.82f, 0.88f);
            var hint = new GUIStyle(GUI.skin.label) { fontSize = 11, wordWrap = true };
            hint.normal.textColor = new Color(0.85f, 0.9f, 0.93f);

            var panel = new Rect(10, 10, 420, 232);
            hudRect = new Rect(0, 0, (panel.xMax + 8) * scale, (panel.yMax + 8) * scale);
            GUI.Box(panel, GUIContent.none);
            GUI.Label(new Rect(panel.x + 10, panel.y + 6, panel.width - 20, 22), data.title, title);
            GUI.Label(new Rect(panel.x + 10, panel.y + 27, panel.width - 20, 16), data.subtitle, sub);

            string line;
            if (mode == Mode.Walk)
            {
                string room = col.RoomNameAt(walker.x, walker.z) ?? "corridor";
                line = string.Format(CultureInfo.InvariantCulture,
                    "WALK  {0}  pos ({1:0.0}, {2:0.0})  floor {3:0.00} m  yaw {4:0}°  {5:0} fps",
                    room, walker.x, walker.z, walker.y, walker.yaw * Mathf.Rad2Deg, fpsSmoothed);
            }
            else if (mode == Mode.Orbit)
            {
                line = string.Format(CultureInfo.InvariantCulture, "ORBIT  dist {0:0.0} m  {1:0} fps", orbitDist, fpsSmoothed);
            }
            else if (customCam)
            {
                line = string.Format(CultureInfo.InvariantCulture, "LABEL VIEW  {0}  {1:0} fps", selectedLabel >= 0 ? labels[selectedLabel].title : "custom", fpsSmoothed);
            }
            else
            {
                line = string.Format(CultureInfo.InvariantCulture, "CAM {0}/{1}  {2}  {3:0} fps",
                    camIndex + 1, data.cams.Length, data.cams[camIndex].label, fpsSmoothed);
            }
            GUI.Label(new Rect(panel.x + 10, panel.y + 47, panel.width - 20, 18), line, hint);
            GUI.Label(new Rect(panel.x + 10, panel.y + 65, panel.width - 20, 30),
                "[ ] cameras  ·  drag orbit  ·  wheel zoom  ·  W walk  ·  O orbit  ·  Esc back", hint);
            GUI.Label(new Rect(panel.x + 10, panel.y + 88, panel.width - 20, 18),
                string.Format("L labels: {0}  ·  T textures: {1}  ·  Q quality: {2}", labelsOn ? "on" : "off", texturesOn ? "on" : "off", quality), hint);

            float bw = 86f, bh = 26f, by = panel.y + 112f;
            if (GUI.Button(new Rect(panel.x + 10, by, bw, bh), "Walk (W)")) EnterWalk();
            if (GUI.Button(new Rect(panel.x + 10 + bw + 8, by, bw, bh), "Orbit (O)"))
            {
                if (mode == Mode.Orbit) ExitToCam(); else EnterOrbit();
            }
            if (GUI.Button(new Rect(panel.x + 10 + (bw + 8) * 2, by, bw, bh), "Prev [")) CycleCam(-1);
            if (GUI.Button(new Rect(panel.x + 10 + (bw + 8) * 3, by, bw, bh), "Next ]")) CycleCam(1);
            if (GUI.Button(new Rect(panel.x + 10, by + 34, bw, bh), mode == Mode.Cam ? "Cameras" : "Exit (Esc)"))
                ExitToCam();
            if (GUI.Button(new Rect(panel.x + 10 + bw + 8, by + 34, bw, bh), labelsOn ? "Labels on" : "Labels off")) ToggleLabels();
            if (GUI.Button(new Rect(panel.x + 10 + (bw + 8) * 2, by + 34, bw, bh), texturesOn ? "Maps on" : "Maps off")) ToggleTextures();
            if (GUI.Button(new Rect(panel.x + 10 + (bw + 8) * 3, by + 34, bw, bh), "Quality " + quality)) CycleQuality();

            if (mode == Mode.Walk)
            {
                var wh = new GUIStyle(GUI.skin.box) { alignment = TextAnchor.MiddleCenter, fontSize = 12 };
                GUI.Box(new Rect(Screen.width / scale * 0.5f - 210, 10, 420, 28),
                    "WASD move  ·  Shift run  ·  drag to look  ·  Esc exit");
            }

            // world labels (port of the web viewer labels)
            if (labelsOn && labelVisible.Length == labels.Count)
            {
                for (int i = 0; i < labels.Count; i++)
                {
                    if (!labelVisible[i]) continue;
                    var def = labels[i];
                    var st = new GUIStyle(GUI.skin.box) { fontSize = 11, alignment = TextAnchor.MiddleCenter, wordWrap = false, padding = new RectOffset(4, 4, 2, 2) };
                    if (def.kind == 0) st.normal.textColor = new Color(0.87f, 0.94f, 1f);
                    else if (def.kind == 1) st.normal.textColor = new Color(1f, 0.85f, 0.55f);
                    else st.normal.textColor = new Color(0.72f, 0.95f, 0.82f);
                    if (i == selectedLabel) { st.normal.textColor = Color.white; st.fontStyle = FontStyle.Bold; }
                    float w = Mathf.Max(46f, 8.2f * def.shortName.Length + 18f), h = 22f;
                    var r = new Rect(labelGuiX[i] - w * 0.5f, labelGuiY[i] - h * 0.5f, w, h);
                    GUI.Box(r, def.shortName, st);
                }
            }

            // info card for the selected label
            if (selectedLabel >= 0 && selectedLabel < labels.Count)
            {
                var def = labels[selectedLabel];
                var rst = new GUIStyle(GUI.skin.label) { fontSize = 11, wordWrap = true };
                rst.normal.textColor = new Color(0.9f, 0.94f, 0.96f);
                float cw = 340f, valW = cw - 124f;
                float[] rowH = new float[def.rowKeys.Count];
                float rowsH = 0f;
                for (int i = 0; i < def.rowKeys.Count; i++)
                {
                    rowH[i] = Mathf.Max(19f, rst.CalcHeight(new GUIContent(def.rowVals[i]), valW) + 1f);
                    rowsH += rowH[i];
                }
                float ch = Mathf.Min(620f, 84f + rowsH);
                var card = new Rect(Screen.width / scale - cw - 14f, 100f, cw, ch);
                cardRectPx = new Rect(card.x * scale, card.y * scale, card.width * scale, card.height * scale);
                GUI.Box(card, GUIContent.none);
                string kindText = def.kind == 0 ? "ROOM / AREA" : def.kind == 1 ? "DOOR" : "MECH";
                var kst = new GUIStyle(GUI.skin.label) { fontSize = 10, fontStyle = FontStyle.Bold };
                kst.normal.textColor = new Color(1f, 0.81f, 0.42f);
                GUI.Label(new Rect(card.x + 10, card.y + 6, card.width - 44, 16), kindText, kst);
                var tst = new GUIStyle(GUI.skin.label) { fontSize = 14, fontStyle = FontStyle.Bold, wordWrap = true };
                tst.normal.textColor = Color.white;
                GUI.Label(new Rect(card.x + 10, card.y + 22, card.width - 44, 22), def.title, tst);
                var sst = new GUIStyle(GUI.skin.label) { fontSize = 11 };
                sst.normal.textColor = new Color(0.72f, 0.82f, 0.88f);
                GUI.Label(new Rect(card.x + 10, card.y + 45, card.width - 20, 16), def.sub, sst);
                float y = card.y + 66f;
                for (int i = 0; i < def.rowKeys.Count; i++)
                {
                    float rh = rowH[i];
                    GUI.Label(new Rect(card.x + 10, y, 104, 16), def.rowKeys[i], sst);
                    GUI.Label(new Rect(card.x + 114, y, card.width - 124, rh + 14f), def.rowVals[i], rst);
                    y += rh;
                }
                if (GUI.Button(new Rect(card.x + card.width - 28, card.y + 6, 20, 20), "X")) CloseCard();
            }
            else
            {
                cardRectPx = new Rect();
            }
            GUI.matrix = old;
        }
    }
}
