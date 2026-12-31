using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace Ironhold.EditorTools
{
    // Builds the Unity ring scene from the converted ring assets:
    //   RingMesh asset, materials, lighting, camera with RingViewController,
    //   Assets/Scenes/RingLevel.unity.
    // Run from the menu Ironhold > Build Ring Scene or with
    //   Unity.exe -batchmode -quit -projectPath <project> -executeMethod Ironhold.EditorTools.RingSceneBuilder.Build
    public static class RingSceneBuilder
    {
        const string GenDir = "Assets/Ring/Generated";
        const string MatDir = "Assets/Ring/Generated/Materials";
        const string MeshPath = "Assets/Ring/Generated/RingMesh.asset";
        const string ScenePath = "Assets/Scenes/RingLevel.unity";
        const string TexDir = "Assets/Ring/Textures";

        static Color Hex(int rgb)
        {
            return new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f, 1f);
        }

        [MenuItem("Ironhold/Build Ring Scene")]
        public static void Build()
        {
            var data = RingStore.Load();
            Directory.CreateDirectory(GenDir);
            Directory.CreateDirectory(MatDir);
            Directory.CreateDirectory("Assets/Scenes");
            AssetDatabase.Refresh();

            ConfigureTextures();
            Material[] mats = BuildMaterials();
            Mesh mesh = BuildMeshAsset();

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            var root = new GameObject("IRONHOLD MECHA DEPOT - RING LEVEL");
            var model = new GameObject("Ring Model");
            model.transform.SetParent(root.transform, false);
            model.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = model.AddComponent<MeshRenderer>();
            mr.sharedMaterials = mats;
            mr.shadowCastingMode = ShadowCastingMode.On;
            mr.receiveShadows = true;

            SetupEnvironment(data, root.transform);

            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            camGo.transform.SetParent(root.transform, false);
            var cam = camGo.AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = Hex(0x070c12);
            cam.allowHDR = true;
            cam.allowMSAA = true;
            camGo.AddComponent<AudioListener>();
            camGo.AddComponent<RingViewController>();
            int def = RingViewController.FindCam(data, data.defaultCam);
            RingViewController.ApplyPreset(cam, data, data.cams[def]);

            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("RING_BUILD_OK mesh verts=" + mesh.vertexCount + " tris=" + (mesh.triangles.Length / 3) +
                      " submeshes=" + mesh.subMeshCount + " materials=" + mats.Length + " scene=" + ScenePath);
        }

        [MenuItem("Ironhold/Build Windows Player")]
        public static void BuildWindowsPlayer()
        {
            var opts = new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                locationPathName = "Build/IronholdRing.exe",
                target = BuildTarget.StandaloneWindows64,
                options = BuildOptions.None,
            };
            var report = BuildPipeline.BuildPlayer(opts);
            Debug.Log("RING_PLAYER_BUILD " + report.summary.result + " size=" + report.summary.totalSize + " errors=" + report.summary.totalErrors);
        }

        static void ConfigureTextures()
        {
            if (!AssetDatabase.IsValidFolder(TexDir)) return;
            foreach (string guid in AssetDatabase.FindAssets("t:Texture2D", new[] { TexDir }))
            {
                string p = AssetDatabase.GUIDToAssetPath(guid);
                var ti = AssetImporter.GetAtPath(p) as TextureImporter;
                if (ti == null) continue;
                string n = Path.GetFileNameWithoutExtension(p).ToLowerInvariant();
                bool normal = n.Contains("normal");
                bool rough = n.Contains("rough");
                ti.textureType = normal ? TextureImporterType.NormalMap : TextureImporterType.Default;
                ti.sRGBTexture = !(normal || rough);
                ti.wrapMode = TextureWrapMode.Repeat;
                ti.filterMode = FilterMode.Trilinear;
                ti.anisoLevel = 8;
                ti.mipmapEnabled = true;
                ti.maxTextureSize = 2048;
                ti.textureCompression = TextureImporterCompression.CompressedHQ;
                ti.SaveAndReimport();
            }
        }

        static Texture2D Tex(string file)
        {
            var t = AssetDatabase.LoadAssetAtPath<Texture2D>(TexDir + "/" + file);
            if (t == null) throw new Exception("missing texture " + file);
            return t;
        }

        static Material MakeMat(string name, string shader, Action<Material> setup)
        {
            string path = MatDir + "/" + name + ".mat";
            var sh = Shader.Find(shader);
            if (sh == null) throw new Exception("missing shader " + shader);
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null)
            {
                m = new Material(sh);
                AssetDatabase.CreateAsset(m, path);
            }
            else
            {
                m.shader = sh;
            }
            setup(m);
            EditorUtility.SetDirty(m);
            return m;
        }

        static Material[] BuildMaterials()
        {
            var world = MakeMat("RingWorld", "Ironhold/RingWorld", m =>
            {
                m.SetTexture("_MainTex", Tex("atlas_base.jpg"));
                m.SetTexture("_BumpMap", Tex("atlas_normal.jpg"));
                m.SetTexture("_RoughTex", Tex("atlas_rough.jpg"));
                m.SetFloat("_Metallic", 0.3f);
                m.SetFloat("_BumpScale", 0.8f);
            });
            var emissive = MakeMat("RingEmissive", "Ironhold/RingEmissive", m =>
            {
                m.SetTexture("_MainTex", Tex("atlas_emissive.png"));
                m.SetFloat("_Intensity", 1.0f);
            });
            var solid = MakeMat("RingSolid", "Ironhold/RingSolid", m =>
            {
                m.SetFloat("_Metallic", 0.3f);
                m.SetFloat("_Smoothness", 0.25f);
            });
            var glass = MakeMat("RingGlass", "Ironhold/RingGlass", m =>
            {
                m.SetColor("_Color", new Color(0.3467f, 0.6939f, 0.8070f, 0.16f));
                m.SetFloat("_MinLight", 0.35f);
                m.renderQueue = 3000;
            });
            return new[] { world, emissive, solid, glass };
        }

        static Mesh BuildMeshAsset()
        {
            string bytesPath = Application.dataPath + "/Ring/Data/ring-mesh.bytes";
            if (!File.Exists(bytesPath)) throw new Exception("missing " + bytesPath + " (run unity/tools/prepare-ring-unity.mjs)");
            byte[] raw = File.ReadAllBytes(bytesPath);
            var verts = new System.Collections.Generic.List<Vector3>();
            var norms = new System.Collections.Generic.List<Vector3>();
            var tans = new System.Collections.Generic.List<Vector4>();
            var cols = new System.Collections.Generic.List<Color>();
            var uvs = new System.Collections.Generic.List<Vector2>();
            var subIndices = new System.Collections.Generic.List<int[]>();
            var subBases = new System.Collections.Generic.List<int>();

            using (var br = new BinaryReader(new MemoryStream(raw)))
            {
                string magic = System.Text.Encoding.ASCII.GetString(br.ReadBytes(4));
                if (magic != "RGU1") throw new Exception("bad ring-mesh.bytes magic " + magic);
                int subCount = br.ReadInt32();
                for (int s = 0; s < subCount; s++)
                {
                    int material = br.ReadInt32();
                    int vertCount = br.ReadInt32();
                    int idxCount = br.ReadInt32();
                    int flags = br.ReadByte();
                    int baseVertex = verts.Count;
                    for (int i = 0; i < vertCount; i++)
                    {
                        float x = br.ReadSingle(), y = br.ReadSingle(), z = br.ReadSingle();
                        verts.Add(new Vector3(x, y, z));
                        tans.Add(Vector4.zero);
                        cols.Add(Color.white);
                        uvs.Add(Vector2.zero);
                    }
                    for (int i = 0; i < vertCount; i++)
                        norms.Add(new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle()));
                    if ((flags & 4) != 0)
                        for (int i = 0; i < vertCount; i++)
                            tans[baseVertex + i] = new Vector4(br.ReadSingle(), br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                    if ((flags & 2) != 0)
                        for (int i = 0; i < vertCount; i++)
                            cols[baseVertex + i] = new Color(br.ReadSingle(), br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                    if ((flags & 1) != 0)
                        for (int i = 0; i < vertCount; i++)
                            uvs[baseVertex + i] = new Vector2(br.ReadSingle(), br.ReadSingle());
                    var idx = new int[idxCount];
                    for (int i = 0; i < idxCount; i++) idx[i] = (int)br.ReadUInt32() + baseVertex;
                    subIndices.Add(idx);
                    subBases.Add(baseVertex);
                }
            }

            if (AssetDatabase.LoadAssetAtPath<Mesh>(MeshPath) != null) AssetDatabase.DeleteAsset(MeshPath);
            var mesh = new Mesh();
            mesh.name = "RingMesh";
            mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(verts);
            mesh.SetNormals(norms);
            mesh.SetTangents(tans);
            mesh.SetColors(cols);
            mesh.SetUVs(0, uvs);
            mesh.subMeshCount = subIndices.Count;
            for (int s = 0; s < subIndices.Count; s++) mesh.SetTriangles(subIndices[s], s, false);
            mesh.RecalculateBounds();
            AssetDatabase.CreateAsset(mesh, MeshPath);
            return mesh;
        }

        static void SetupEnvironment(RingDataJson data, Transform parent)
        {
            var lightsRoot = new GameObject("Lighting");
            lightsRoot.transform.SetParent(parent, false);

            RenderSettings.skybox = null;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.749f, 0.851f, 0.918f);
            RenderSettings.ambientEquatorColor = new Color(0.52f, 0.55f, 0.52f);
            RenderSettings.ambientGroundColor = new Color(0.165f, 0.129f, 0.094f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = Hex(0x070c12);
            RenderSettings.fogStartDistance = data.fogStart;
            RenderSettings.fogEndDistance = data.fogEnd;

            // Directions match the web viewer (lights sit at these map positions, aim at the origin).
            AddDir(lightsRoot.transform, "Sun Key", 0xfff0d8, 1.25f, 55f, 95f, 48f, true);
            AddDir(lightsRoot.transform, "Fill Cool", 0x7fd8ff, 0.45f, -70f, 50f, -55f, false);
            AddDir(lightsRoot.transform, "Rim Warm", 0xffb066, 0.28f, 15f, 30f, -90f, false);

            if (data.zoneLights != null)
            {
                for (int i = 0; i < data.zoneLights.Length; i++)
                {
                    var zl = data.zoneLights[i];
                    var go = new GameObject("Zone Light " + (i + 1));
                    go.transform.SetParent(lightsRoot.transform, false);
                    go.transform.position = new Vector3(-zl.p[0], zl.p[1], zl.p[2]);
                    var pl = go.AddComponent<Light>();
                    pl.type = LightType.Point;
                    pl.color = Hex(zl.c);
                    pl.range = 55f;
                    pl.intensity = Mathf.Max(0.5f, zl.i / 120f);
                    pl.shadows = LightShadows.None;
                }
            }

            // two softer fill lamps per zone (same as level-viewer.mjs)
            if (data.fillLights != null)
            {
                for (int i = 0; i < data.fillLights.Length; i++)
                {
                    var fl = data.fillLights[i];
                    var go = new GameObject("Fill Light " + (i + 1));
                    go.transform.SetParent(lightsRoot.transform, false);
                    go.transform.position = new Vector3(-fl.x, fl.y, fl.z);
                    var pl = go.AddComponent<Light>();
                    pl.type = LightType.Point;
                    pl.color = Hex(fl.c);
                    pl.range = fl.range;
                    pl.intensity = Mathf.Max(0.15f, fl.i / 120f);
                    pl.shadows = LightShadows.None;
                }
            }
            QualitySettings.pixelLightCount = 8;
            QualitySettings.shadowDistance = 300f;
        }

        static void AddDir(Transform parent, string name, int color, float intensity, float x, float y, float z, bool shadows)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            go.transform.rotation = Quaternion.LookRotation(new Vector3(x, -y, -z).normalized, Vector3.up);
            var l = go.AddComponent<Light>();
            l.type = LightType.Directional;
            l.color = Hex(color);
            l.intensity = intensity;
            l.shadows = shadows ? LightShadows.Soft : LightShadows.None;
            if (shadows)
            {
                l.shadowStrength = 0.85f;
                l.shadowBias = 0.05f;
                l.shadowNormalBias = 0.4f;
                RenderSettings.sun = l;
            }
        }
    }
}
