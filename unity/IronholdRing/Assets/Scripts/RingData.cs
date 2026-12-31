using System;
using UnityEngine;

namespace Ironhold
{
    [Serializable]
    public class ZoneLightJson
    {
        public float[] p;
        public int c;
        public float i;
    }

    [Serializable]
    public class FillLightJson
    {
        public float x, y, z;
        public int c;
        public float i, range;
    }

    [Serializable]
    public class CamJson
    {
        public string key;
        public string label;
        public bool ortho;
        public float fov, near, far, halfH;
        public float[] pos;
        public float[] up;
        public float[] look;
    }

    [Serializable]
    public class RoomJson
    {
        public string id, name, sub, note;
        public int num;
        public float[] center;
        public float[] size;
        public float radius, ceilingY, labelY, floorY;
    }

    [Serializable]
    public class DoorJson
    {
        public string id, name, shortName, kind, from, to, note;
        public float[] center;
        public float[] fromCenter;
        public float width, headerY;
    }

    [Serializable]
    public class DoorClearJson
    {
        public string id, kind, type, state, axis, note;
        public float[] center;
        public float[] panelY;
        public float headerY, clearWidth, clearHeight, wallX;
        public bool walkerFits, floorPassageOpen, passage;
        public string[] mechsPass;
    }

    [Serializable]
    public class DoorClearanceJson
    {
        public string note;
        public float walkerWidth, narrowestDoorWidth;
        public DoorClearJson[] doors;
        public string[] mechsFitNarrowest;
    }

    [Serializable]
    public class MechJson
    {
        public string key;
        public float x, z, height, radius, width;
        public int parts;
    }

    [Serializable]
    public class WalkShapeJson
    {
        public string kind;
        public float[] min;
        public float[] max;
        public float[] center;
        public float radius, r0, r1, floorY;
    }

    [Serializable]
    public class SpawnJson
    {
        public float x, z, yaw;
    }

    [Serializable]
    public class WalkJson
    {
        public float eye, radius, speed, runSpeed;
    }

    [Serializable]
    public class BoxJson
    {
        public float[] min;
        public float[] max;
    }

    [Serializable]
    public class ObbJson
    {
        public float x, z, w, d, rot, y0, y1;
    }

    [Serializable]
    public class CylJson
    {
        public float x, z, r, y0, y1;
    }

    [Serializable]
    public class ArcJson
    {
        public float cx, cz, r, thick, a0, a1, y0, y1;
    }

    [Serializable]
    public class CollisionJson
    {
        public BoxJson[] boxes;
        public ObbJson[] obbs;
        public CylJson[] cylinders;
        public ArcJson[] arcs;
    }

    [Serializable]
    public class CountsJson
    {
        public int boxes, obbs, cylinders, arcs, walkable, rooms, doors;
    }

    [Serializable]
    public class ClearanceJson
    {
        public float mechMaxHeight, mechMaxWidth, heightMargin;
        public bool mechsPassDoorHeaders;
        public string note;
    }

    [Serializable]
    public class RingDataJson
    {
        public string title, subtitle, defaultCam;
        public float fogStart, fogEnd, doorHeaderY;
        public ZoneLightJson[] zoneLights;
        public FillLightJson[] fillLights;
        public CamJson[] cams;
        public RoomJson[] rooms;
        public DoorJson[] doors;
        public string[] mechNames;
        public MechJson[] mechs;
        public WalkShapeJson[] walkable;
        public SpawnJson spawn;
        public WalkJson walk;
        public CollisionJson collision;
        public CountsJson counts;
        public ClearanceJson clearance;
        public DoorClearanceJson doorClearance;
        public string[] materials;
        public string[] textures;
    }

    public static class RingStore
    {
        static RingDataJson cached;

        public static RingDataJson Load()
        {
            if (cached != null) return cached;
            var ta = Resources.Load<TextAsset>("ring-data");
            if (ta == null) throw new Exception("Assets/Resources/ring-data.json not found");
            cached = JsonUtility.FromJson<RingDataJson>(ta.text);
            return cached;
        }
    }
}
