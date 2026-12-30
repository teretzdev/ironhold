using System;
using System.Collections;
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
    // All gameplay coordinates are map coordinates (+x east, +z south, same as the
    // web viewer). Unity world positions use X = -mapX; the U() helper converts.
    public class RingViewController : MonoBehaviour
    {
        public enum Mode { Cam, Orbit, Walk }

        static readonly Color BgColor = new Color32(0x07, 0x0c, 0x12, 255);

        RingDataJson data;
        RingCollision col;
        RingWalker walker;
        Camera cam;

        public Mode mode = Mode.Cam;
        int camIndex;
        bool dragging;
        Vector3 lastMouse;
        Rect hudRect;

        // orbit state in map coordinates
        Vector3 orbitTarget;
        float orbitDist = 100f, orbitTheta = 0f, orbitPhi = 0.6f;

        float fpsSmoothed = 60f;

        public static Vector3 U(float x, float y, float z) { return new Vector3(-x, y, z); }
        public static Vector3 U(Vector3 v) { return new Vector3(-v.x, v.y, v.z); }
        public static Vector3 V(Vector3 u) { return new Vector3(-u.x, u.y, u.z); }
        static Color Hex(int rgb)
        {
            return new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f, 1f);
        }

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
            hudRect = new Rect(0, 0, 420, 170);
        }

        void Start()
        {
            var args = Environment.GetCommandLineArgs();
            string shot = null;
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "-ringcam" && i + 1 < args.Length)
                {
                    camIndex = FindCam(data, args[i + 1]);
                    if (mode == Mode.Cam) ApplyPreset(cam, data, data.cams[camIndex]);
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
            }
            if (!string.IsNullOrEmpty(shot)) StartCoroutine(CaptureAndQuit(shot));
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

        public void EnterWalkAt(float x, float z, float yaw)
        {
            if (!walker.Set(x, z, yaw)) walker.Enter();
            else { walker.pitch = 0f; walker.y = col.FloorAt(x, z) ?? 0f; }
            mode = Mode.Walk;
        }

        void EnterWalk()
        {
            walker.Enter();
            mode = Mode.Walk;
            ApplyPreset(cam, data, data.cams[camIndex]);
            ApplyWalkPose(cam, col, walker.x, walker.z, walker.yaw, walker.pitch);
        }

        void ExitToCam()
        {
            mode = Mode.Cam;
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
            ApplyPreset(cam, data, data.cams[camIndex]);
        }

        void Update()
        {
            if (data == null) return;
            float dt = Mathf.Min(0.1f, Time.deltaTime);
            if (dt > 0f) fpsSmoothed = Mathf.Lerp(fpsSmoothed, 1f / dt, 0.05f);

            if (Input.GetKeyDown(KeyCode.Escape) && mode != Mode.Cam) { ExitToCam(); }
            if (Input.GetKeyDown(KeyCode.LeftBracket)) CycleCam(-1);
            if (Input.GetKeyDown(KeyCode.RightBracket)) CycleCam(1);
            if (Input.GetKeyDown(KeyCode.O))
            {
                if (mode == Mode.Orbit) ExitToCam(); else EnterOrbit();
            }
            if (Input.GetKeyDown(KeyCode.W) && mode != Mode.Walk) EnterWalk();

            // Mouse look / orbit drag: ignore drags that start on the HUD panel
            Vector3 mouse = Input.mousePosition;
            bool overHud = hudRect.width > 0 && (Screen.height - mouse.y) < hudRect.height && mouse.x < hudRect.width;
            if (Input.GetMouseButtonDown(0) && !overHud) dragging = true;
            if (Input.GetMouseButtonUp(0)) dragging = false;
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
                float scroll = Input.mouseScrollDelta.y;
                if (Mathf.Abs(scroll) > 1e-4f)
                    orbitDist = Mathf.Clamp(orbitDist * Mathf.Exp(scroll * 0.12f), 2f, 300f);
                UpdateOrbitCamera();
            }

            if (mode == Mode.Walk)
            {
                float f = 0f, s = 0f, turn = 0f;
                if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) f += 1f;
                if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) f -= 1f;
                if (Input.GetKey(KeyCode.D)) s += 1f;
                if (Input.GetKey(KeyCode.A)) s -= 1f;
                if (Input.GetKey(KeyCode.LeftArrow)) turn += 1f;
                if (Input.GetKey(KeyCode.RightArrow)) turn -= 1f;
                bool run = Input.GetKey(KeyCode.LeftShift) || Input.GetKey(KeyCode.RightShift);
                walker.Step(dt, f, s, turn, run);
                ApplyWalkPose(cam, col, walker.x, walker.z, walker.yaw, walker.pitch);
            }
        }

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

            var panel = new Rect(10, 10, 400, 156);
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
            else
            {
                line = string.Format(CultureInfo.InvariantCulture, "CAM {0}/{1}  {2}  {3:0} fps",
                    camIndex + 1, data.cams.Length, data.cams[camIndex].label, fpsSmoothed);
            }
            GUI.Label(new Rect(panel.x + 10, panel.y + 47, panel.width - 20, 18), line, hint);
            GUI.Label(new Rect(panel.x + 10, panel.y + 65, panel.width - 20, 30),
                "[ ] cameras  ·  drag orbit  ·  wheel zoom  ·  W walk  ·  O orbit  ·  Esc back", hint);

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

            if (mode == Mode.Walk)
            {
                var wh = new GUIStyle(GUI.skin.box) { alignment = TextAnchor.MiddleCenter, fontSize = 12 };
                GUI.Box(new Rect(Screen.width / scale * 0.5f - 210, 10, 420, 28),
                    "WASD move  ·  Shift run  ·  drag to look  ·  Esc exit", wh);
            }
            GUI.matrix = old;
        }
    }
}
