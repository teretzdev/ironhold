// Ring world: albedo * vertex colour, normal map, metallic-roughness map
// (G = roughness, B = metallic, material metallic factor applies).
// Double-sided like the glTF material (Cull Off).
Shader "Ironhold/RingWorld"
{
    Properties
    {
        _MainTex ("Base (RGB)", 2D) = "white" {}
        _BumpMap ("Normal", 2D) = "bump" {}
        _RoughTex ("Roughness (G), Metal (B)", 2D) = "white" {}
        _Metallic ("Metallic Factor", Range(0, 1)) = 0.3
        _BumpScale ("Normal Scale", Float) = 0.8
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Cull Off
        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.5
        sampler2D _MainTex, _BumpMap, _RoughTex;
        float _Metallic, _BumpScale;
        struct Input
        {
            float2 uv_MainTex;
            float4 color : COLOR;
        };
        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            fixed4 c = tex2D(_MainTex, IN.uv_MainTex);
            fixed4 mr = tex2D(_RoughTex, IN.uv_MainTex);
            o.Albedo = c.rgb * IN.color.rgb;
            o.Normal = UnpackScaleNormal(tex2D(_BumpMap, IN.uv_MainTex), _BumpScale);
            o.Metallic = saturate(_Metallic * mr.b);
            o.Smoothness = saturate(1.0 - mr.g);
            o.Occlusion = 1.0;
            o.Alpha = 1.0;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
