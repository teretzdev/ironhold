// Ring solids: plain painted parts, colour comes from vertex COLOR_0 (glTF base colours).
Shader "Ironhold/RingSolid"
{
    Properties
    {
        _Metallic ("Metallic Factor", Range(0, 1)) = 0.3
        _Smoothness ("Smoothness", Range(0, 1)) = 0.25
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Cull Back
        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.0
        float _Metallic, _Smoothness;
        struct Input
        {
            float4 color : COLOR;
        };
        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            o.Albedo = IN.color.rgb;
            o.Metallic = _Metallic;
            o.Smoothness = _Smoothness;
            o.Occlusion = 1.0;
            o.Alpha = 1.0;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
