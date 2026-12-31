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
        _MapsOn ("Surface Maps On (1/0)", Float) = 1
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Cull Off
        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.5
        sampler2D _MainTex, _BumpMap, _RoughTex;
        float _Metallic, _BumpScale, _MapsOn;
        struct Input
        {
            float2 uv_MainTex;
            float4 color : COLOR;
        };
        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            // _MapsOn = 0 turns off base, normal and roughness/metal maps (texture toggle / low quality)
            fixed4 c = lerp(fixed4(1, 1, 1, 1), tex2D(_MainTex, IN.uv_MainTex), _MapsOn);
            fixed4 mr = lerp(fixed4(1, 0.75, 0, 1), tex2D(_RoughTex, IN.uv_MainTex), _MapsOn);
            fixed3 nm = lerp(fixed3(0.5, 0.5, 1), tex2D(_BumpMap, IN.uv_MainTex).rgb, _MapsOn);
            o.Albedo = c.rgb * IN.color.rgb;
            o.Normal = UnpackScaleNormal(fixed4(nm, 1), _BumpScale);
            o.Metallic = saturate(_Metallic * mr.b);
            o.Smoothness = saturate(1.0 - mr.g);
            o.Occlusion = 1.0;
            o.Alpha = 1.0;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
