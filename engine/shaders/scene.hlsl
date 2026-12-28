struct Frame {
    float4x4 viewProjection;
    float4 camera;
    float4 ambient;
    float4 ground;
    float4 lightDirection;
    float4 lightColor;
    float4x4 shadowMatrix;
    float4x4 reflectionMatrix;
    float4 shadow;
    float4 clip;
    float4 lightDirection2;
    float4 lightColor2;
    float4 fogColor;
    float4 fogRange;
};

struct Object {
    float4x4 model;
    float4x4 normal;
    float4 color;
    float4 params;
    float4 extraA;
    float4 extraB;
    float4 flags;
    float4 surface;
};

[[vk::binding(0, 3)]] ConstantBuffer<Frame> frame;
static Object object;
[[vk::binding(0, 0)]] Texture2D map0;
[[vk::binding(1, 0)]] Texture2D map1;
[[vk::binding(2, 0)]] Texture2D map2;
[[vk::binding(3, 0)]] TextureCube environment;
[[vk::binding(4, 0)]] Texture2D shadowMap;
[[vk::binding(0, 1)]] SamplerState sampler0;
[[vk::binding(1, 1)]] SamplerState sampler1;
[[vk::binding(2, 1)]] SamplerState sampler2;
[[vk::binding(3, 1)]] SamplerState environmentSampler;

static const float kEnvironmentMaxLod = 5.0;

#ifdef SR_WEBGL
[[vk::binding(5, 0)]] Texture2D<float4> boneData;
[[vk::binding(6, 0)]] Texture2D<float4> objectData;
static const uint kBoneRowTexels = 1024;
static const uint kObjectsPerRow = 64;
static const uint kObjectTexels = 14;
#define SR_INSTANCE SV_VulkanInstanceID

float4 boneTexel(uint index) {
    return boneData.Load(int3(index % kBoneRowTexels, index / kBoneRowTexels, 0));
}

float4 objectTexel(uint index, uint member) {
    uint column = index % kObjectsPerRow * kObjectTexels + member;
    return objectData.Load(int3(column, index / kObjectsPerRow, 0));
}

float4x4 objectMatrix(uint index, uint member) {
    return transpose(float4x4(objectTexel(index, member), objectTexel(index, member + 1),
                              objectTexel(index, member + 2), objectTexel(index, member + 3)));
}

Object loadObject(uint index) {
    Object loaded;
    loaded.model = objectMatrix(index, 0);
    loaded.normal = objectMatrix(index, 4);
    loaded.color = objectTexel(index, 8);
    loaded.params = objectTexel(index, 9);
    loaded.extraA = objectTexel(index, 10);
    loaded.extraB = objectTexel(index, 11);
    loaded.flags = objectTexel(index, 12);
    loaded.surface = objectTexel(index, 13);
    return loaded;
}
#else
[[vk::binding(0, 2)]] StructuredBuffer<float4> bones;
[[vk::binding(1, 2)]] StructuredBuffer<Object> objects;
#define SR_INSTANCE SV_InstanceID

float4 boneTexel(uint index) {
    return bones[index];
}

Object loadObject(uint index) {
    return objects[index];
}
#endif

struct Input {
    float3 position : ATTRIB0;
    float3 normal : ATTRIB1;
    float2 uv : ATTRIB2;
    float4 skinIndex : ATTRIB3;
    float4 skinWeight : ATTRIB4;
    float4 color : ATTRIB5;
    float2 extra : ATTRIB6;
};

struct Varyings {
    float4 position : SV_Position;
    float2 uv : TEXCOORD0;
    float3 normal : TEXCOORD1;
    float3 world : TEXCOORD2;
    float3 local : TEXCOORD3;
    float4 color : TEXCOORD4;
    float index : TEXCOORD5;
    float2 uv2 : TEXCOORD6;
};

float4x4 boneAt(float index) {
    uint first = (uint(index) + uint(object.flags.x) - 1) * 4;
    return transpose(float4x4(boneTexel(first), boneTexel(first + 1), boneTexel(first + 2),
                              boneTexel(first + 3)));
}

Varyings transformVertex(Input input, float3 offset) {
    float4 position = float4(input.position + offset, 1.0);
    float3 normal = input.normal;
    if (object.flags.x > 0.5) {
        float4x4 skin = boneAt(input.skinIndex.x) * input.skinWeight.x
                      + boneAt(input.skinIndex.y) * input.skinWeight.y
                      + boneAt(input.skinIndex.z) * input.skinWeight.z
                      + boneAt(input.skinIndex.w) * input.skinWeight.w;
        position = float4(mul(skin, position).xyz, 1.0);
        normal = mul(skin, float4(normal, 0.0)).xyz;
    }
    float4 world = mul(object.model, position);
    Varyings output;
    output.position = mul(frame.viewProjection, world);
    output.uv = input.uv * object.params.zw;
    output.normal = mul(object.normal, float4(normal, 0.0)).xyz;
    output.world = world.xyz;
    output.local = input.position;
    output.color = input.color;
    output.index = 0;
    output.uv2 = input.extra;
    return output;
}

Varyings vsMain(Input input, uint instance : SR_INSTANCE) {
    object = loadObject(instance);
    Varyings output = transformVertex(input, float3(0.0, 0.0, 0.0));
    output.index = instance;
    return output;
}

Varyings vsOutline(Input input, uint instance : SR_INSTANCE) {
    object = loadObject(instance);
    Varyings output = transformVertex(input, input.color.xyz * object.extraA.x * input.extra.x);
    output.index = instance;
    return output;
}

float3 toSrgb(float3 color) {
    float3 low = color * 12.92;
    float3 high = 1.055 * pow(max(color, 0.0), 1.0 / 2.4) - 0.055;
    return lerp(high, low, step(color, float3(0.0031308, 0.0031308, 0.0031308)));
}

void dissolve(float2 pixel, float solid) {
    if (solid < 1.0 && frac(52.9829189 * frac(dot(pixel, float2(0.06711056, 0.00583715)))) >= solid)
        discard;
}

void clipPlane(float3 world) {
    if (frame.clip.x > 0.5 && world.y < frame.clip.y)
        discard;
}

float3 toLinear(float3 color) {
    float3 low = color / 12.92;
    float3 high = pow((max(color, 0.0) + 0.055) / 1.055, 2.4);
    return lerp(high, low, step(color, float3(0.04045, 0.04045, 0.04045)));
}

float4 surfaceColor(Varyings input) {
    float4 color = object.color * map0.Sample(sampler0, input.uv);
    color *= lerp(float4(1.0, 1.0, 1.0, 1.0), input.color, object.flags.y);
    color.a *= object.params.x;
    if (color.a < object.params.y) discard;
    if (object.surface.w > 0.5) color.a = 1.0;
    return color;
}

float3 applyFog(float3 color, float3 world) {
    if (frame.fogRange.z < 0.5 || object.flags.z < 0.5)
        return color;
    float depth = mul(frame.viewProjection, float4(world, 1.0)).w;
    return lerp(color, frame.fogColor.rgb, smoothstep(frame.fogRange.x, frame.fogRange.y, depth));
}

float4 psBasic(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float4 color = surfaceColor(input);
    return float4(applyFog(toSrgb(color.rgb), input.world), color.a);
}

float2 environmentBrdf(float roughness, float facing) {
    float4 r = roughness * float4(-1.0, -0.0275, -0.572, 0.022) + float4(1.0, 0.0425, 1.04, -0.04);
    float a004 = min(r.x * r.x, exp2(-9.28 * facing)) * r.x + r.y;
    return float2(-1.04, 1.04) * a004 + r.zw;
}

float4 psStandard(Varyings input, bool front : SV_IsFrontFace) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    float3 emissive = map1.Sample(sampler1, input.uv).rgb * object.extraB.rgb;
    float2 material = map2.Sample(sampler2, input.uv).gb;
    clipPlane(input.world);
    float4 color = surfaceColor(input);
    float roughness = clamp(object.surface.x * material.x, 0.045, 1.0);
    float metalness = saturate(object.surface.y * material.y);
    float3 normal = normalize(input.normal) * (front ? 1.0 : -1.0);
    float3 view = normalize(frame.camera.xyz - input.world);
    float3 diffuse = color.rgb * (1.0 - metalness);
    float3 light = lerp(frame.ground.rgb, frame.ambient.rgb, normal.y * 0.5 + 0.5)
                 + frame.lightColor.rgb * max(dot(normal, frame.lightDirection.xyz), 0.0)
                 + frame.lightColor2.rgb * max(dot(normal, frame.lightDirection2.xyz), 0.0);
    float3 result = diffuse * light + emissive;
    if (object.surface.z > 0.0) {
        float3 irradiance = environment.SampleLevel(environmentSampler, normal, kEnvironmentMaxLod).rgb;
        float3 reflected = reflect(-view, normal);
        reflected = normalize(lerp(reflected, normal, pow(roughness, 4.0)));
        float3 radiance = environment.SampleLevel(environmentSampler, reflected,
            kEnvironmentMaxLod * roughness * (2.0 - roughness)).rgb;
        float3 f0 = lerp(float3(0.04, 0.04, 0.04), color.rgb, metalness);
        float2 brdf = environmentBrdf(roughness, saturate(dot(normal, view)));
        float3 specular = f0 * brdf.x + brdf.y;
        result += (irradiance * diffuse * (1.0 - specular) + radiance * specular) * object.surface.z;
    }
    return float4(toSrgb(result), color.a);
}

float4 psToon(Varyings input, bool front : SV_IsFrontFace) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    float3 lit = map0.Sample(sampler0, input.uv).rgb;
    float3 shaded = map1.Sample(sampler1, input.uv).rgb;
    float shape = map2.Sample(sampler2, input.uv).g;
    clipPlane(input.world);
    dissolve(input.position.xy, object.extraA.y);
    float3 normal = normalize(input.normal) * (front ? 1.0 : -1.0);
    float edge = 0.04 - (shape - 0.5) * 0.25;
    float amount = smoothstep(edge - 0.03, edge + 0.03, dot(normal, object.extraB.xyz));
    return float4(toSrgb(lerp(shaded, lit, amount)), 1.0);
}

float4 psOutline(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    float3 lit = map0.Sample(sampler0, input.uv).rgb;
    clipPlane(input.world);
    dissolve(input.position.xy, object.extraA.y);
    return float4(toSrgb(lit * 0.22), 1.0);
}

float hash(float2 p) {
    return frac(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
}

float noise(float2 p) {
    float2 i = floor(p);
    float2 f = frac(p);
    f = f * f * (3.0 - 2.0 * f);
    return lerp(lerp(hash(i), hash(i + float2(1, 0)), f.x),
                lerp(hash(i + float2(0, 1)), hash(i + float2(1, 1)), f.x), f.y);
}

float fbm(float2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
        v += a * noise(p);
        p *= 2.03;
        a *= 0.5;
    }
    return v;
}

float4 psSky(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float time = object.flags.z;
    float3 zenith = object.color.rgb;
    float3 mid = object.extraA.rgb;
    float3 horizon = object.extraB.rgb;
    float3 sunDirection = object.surface.xyz;
    float3 d = normalize(input.local);
    float h = max(d.y, 0.0);
    float3 col = lerp(horizon, mid, smoothstep(0.0, 0.1, h));
    col = lerp(col, zenith, smoothstep(0.07, 0.34, h));

    float2 p = d.xz / (d.y + 0.22) * 1.7 + float2(time * 0.006, 0.0);
    float cloud = smoothstep(0.5, 0.82, fbm(p + fbm(p * 1.9) * 0.6));
    cloud *= smoothstep(0.015, 0.14, d.y);
    col = lerp(col, float3(1.0, 1.0, 1.0), cloud * 0.92);

    float bearing = atan2(d.x, -d.z);
    float heap = fbm(float2(bearing * 4.2 + 3.1, 0.7 + time * 0.002));
    float puff = fbm(float2(bearing * 17.0, d.y * 38.0) + time * 0.004);
    float crest = 0.012 + 0.17 * smoothstep(0.34, 0.74, heap) + (puff - 0.5) * 0.065;
    float bank = (1.0 - smoothstep(crest - 0.012, crest + 0.006, d.y)) * step(-0.02, d.y);
    float shade = fbm(float2(bearing * 11.0 + 7.0, d.y * 24.0));
    float3 cumulus = lerp(float3(0.62, 0.8, 0.96), float3(1.0, 1.0, 1.0),
        clamp(smoothstep(0.34, 0.66, shade) * 0.7 + smoothstep(crest - 0.07, crest, d.y) * 0.65, 0.0, 1.0));
    cumulus = lerp(horizon, cumulus, smoothstep(0.0, 0.07, d.y));
    col = lerp(col, cumulus, bank);

    float3 star = normalize(float3(0.2, 0.142, -0.97));
    float3 across = normalize(cross(star, float3(0.0, 1.0, 0.0)));
    float2 from = float2(dot(d, across), dot(d, cross(across, star)));
    float near = length(from);
    float turn = atan2(from.y, from.x);
    float rays = pow(abs(cos(turn * 3.0)), 40.0) * exp(-near * 55.0);
    float glow = exp(-near * 190.0) * 1.6 + exp(-near * 38.0) * 0.38;
    col += float3(0.95, 0.98, 1.0) * (rays * 0.95 + glow) * step(0.0, dot(d, star));

    float sun = max(dot(d, sunDirection), 0.0);
    col += float3(1.0, 0.97, 0.86) * (pow(sun, 900.0) * 1.4 + pow(sun, 22.0) * 0.28);
    return float4(toSrgb(col), 1.0);
}

float4 psHill(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float3 base = object.color.rgb;
    float3 crest = object.extraA.rgb;
    float light = clamp(dot(normalize(input.normal),
        normalize(object.surface.xyz + float3(0.0, 0.5, 0.9))), 0.0, 1.0);
    float3 col = lerp(base, crest, smoothstep(0.1, 1.0, input.local.y * 0.5 + light * 0.6));
    col *= 0.9 + 0.2 * fbm(input.world.xz * 0.22);
    col = lerp(col, object.extraB.rgb, smoothstep(70.0, 260.0, length(input.world.xz)) * 0.8);
    return float4(toSrgb(col), 1.0);
}

float4 psCity(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float3 tint = object.color.rgb;
    float3 n = normalize(input.normal);
    float side = clamp(dot(n, normalize(float3(-0.65, 0.35, 0.65))), 0.0, 1.0);
    float3 col = tint * (0.55 + 0.6 * side);
    col = lerp(col, float3(0.8, 0.93, 1.0),
        smoothstep(0.45, 1.0, sin(input.world.y * 0.13 + input.world.x * 0.31)) * 0.45);
    float floors = step(0.62, frac(input.world.y * 0.82));
    float bays = step(0.72, frac((input.world.x + input.world.z) * 0.72));
    col = lerp(col, float3(0.93, 0.97, 1.0), floors * 0.42);
    col = lerp(col, tint * 0.55, bays * 0.35 * (1.0 - floors));
    col = lerp(col, object.extraB.rgb, 0.22 + 0.3 * (1.0 - smoothstep(4.0, 22.0, input.world.y)));
    return float4(toSrgb(col), 1.0);
}

float4 psSeat(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float3 deep = object.color.rgb;
    float3 bright = object.extraA.rgb;
    float3 n = normalize(input.normal);
    float3 v = normalize(frame.camera.xyz - input.world);
    float up = input.local.y / object.extraB.x + 0.5;
    float3 col = lerp(bright, deep, smoothstep(0.0, 0.85, up));
    float gloss = smoothstep(0.58, 0.6, up) * (1.0 - smoothstep(0.78, 0.97, up));
    col = lerp(col, float3(1.0, 1.0, 1.0), gloss * 0.38);
    col = lerp(col, float3(0.62, 0.93, 1.0), smoothstep(0.6, 0.9, n.y));
    col += pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.55;
    return float4(toSrgb(col), 1.0);
}

float4 psBubble(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float3 n = normalize(input.normal);
    float3 v = normalize(frame.camera.xyz - input.world);
    float edge = pow(1.0 - max(dot(n, v), 0.0), 2.2);
    float3 film = 0.75 + 0.25 * cos(6.2831 * (edge * 1.3 + float3(0.0, 0.33, 0.67)));
    float spec = pow(max(dot(reflect(-v, n), normalize(float3(-0.5, 0.7, 0.5))), 0.0), 60.0);
    return float4(toSrgb(lerp(film, float3(1.0, 1.0, 1.0), spec)),
                  clamp(edge * 0.85 + spec + 0.03, 0.0, 1.0));
}

float4 psWater(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    float time = object.flags.z;
    float2 p = input.world.xz;
    float2 wave = float2(noise(p * 0.75 + float2(time * 0.35, 0.0)) - 0.5,
                         noise(p * 1.1 - float2(0.0, time * 0.4)) - 0.5);
    float calm = smoothstep(2.0, 14.0, length(p));
    float4 projected = mul(frame.reflectionMatrix, float4(input.world, 1.0));
    float2 uv = projected.xy / projected.w * float2(0.5, -0.5) + 0.5;
    uv += wave * float2(1.0, -1.0) * lerp(0.004, 0.022, calm);
    float3 reflection = toLinear(map0.SampleLevel(sampler0, uv, 0.0).rgb);

    float3 view = normalize(frame.camera.xyz - input.world);
    float fresnel = pow(1.0 - max(view.y, 0.0), 3.0);
    float3 col = lerp(object.color.rgb, reflection, 0.45 + 0.45 * fresnel);

    float glint = smoothstep(0.74, 0.9, noise(p * 2.4 + wave * 3.0 + time * 0.25));
    col += glint * 0.1 * calm;
    col = lerp(col, object.extraB.rgb, smoothstep(60.0, 300.0, length(p)));
    return float4(toSrgb(col), 1.0);
}

float unpackDepth(float4 packed) {
    return dot(packed, float4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0));
}

float4 psDepth(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    float4 packed = frac(input.position.z * float4(1.0, 255.0, 65025.0, 16581375.0));
    packed -= packed.yzww * float4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
    return packed;
}

float4 psCatcher(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float shaded = 0.0;
    if (frame.shadow.x > 0.5) {
        float3 world = input.world + normalize(input.normal) * frame.shadow.z;
        float4 clip = mul(frame.shadowMatrix, float4(world, 1.0));
        float2 uv = clip.xy * float2(0.5, -0.5) + 0.5;
        if (all(uv > 0.0) && all(uv < 1.0) && clip.z < 1.0) {
            float2 texel = uv / frame.shadow.w;
            int2 corner = int2(floor(texel - 0.5));
            float2 blend = frac(texel - 0.5);
            for (int x = -1; x <= 2; x++) {
                for (int y = -1; y <= 2; y++) {
                    float weight = (x == -1 ? 1.0 - blend.x : x == 2 ? blend.x : 1.0)
                                 * (y == -1 ? 1.0 - blend.y : y == 2 ? blend.y : 1.0);
                    if (unpackDepth(shadowMap.Load(int3(corner + int2(x, y), 0))) < clip.z + frame.shadow.y)
                        shaded += weight / 9.0;
                }
            }
        }
    }
    return float4(toSrgb(object.color.rgb), object.params.x * shaded);
}

float ribbon(float2 p, float height, float swing, float speed, float width) {
    float time = object.flags.z;
    float y = height + swing * sin(p.x * 1.15 + time * speed)
            + swing * 0.55 * sin(p.x * 2.3 - time * speed * 0.7 + 1.7);
    float d = p.y - y;
    float edge = exp(-pow(d / 0.012, 2.0));
    float veil = exp(-pow(d / width, 2.0)) * step(d, 0.0) + exp(-pow(d / 0.025, 2.0)) * step(0.0, d);
    return veil * 0.6 + edge * 0.55;
}

float stripHash(float n) {
    return frac(sin(n * 127.1) * 43758.5453);
}

float4 psBackdrop(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float time = object.flags.z;
    float aspect = object.flags.w;
    float2 p = float2(input.uv.x * aspect, input.uv.y);
    float3 col = lerp(object.color.rgb, object.extraA.rgb,
        smoothstep(0.0, 1.0, input.uv.y + 0.18 * sin(p.x * 0.7 + time * 0.12)));

    col = lerp(col, object.extraB.rgb, clamp(ribbon(p, 0.42, 0.16, 0.55, 0.22), 0.0, 1.0) * 0.8);
    col = lerp(col, object.surface.rgb,
        clamp(ribbon(p + float2(2.1, 0.0), 0.58, 0.13, -0.38, 0.18), 0.0, 1.0) * 0.55);
    col = lerp(col, float3(1.0, 1.0, 1.0),
        clamp(ribbon(p + float2(4.7, 0.0), 0.3, 0.1, 0.8, 0.12), 0.0, 1.0) * 0.35);

    for (int i = 0; i < 22; i++) {
        float n = float(i);
        float speed = 0.025 + stripHash(n + 3.0) * 0.05;
        float rise = frac(stripHash(n + 7.0) + time * speed);
        float2 centre = float2(stripHash(n) * aspect + 0.08 * sin(time * 0.4 + n * 2.0), rise * 1.3 - 0.15);
        float radius = 0.025 + pow(stripHash(n + 11.0), 2.0) * 0.09;
        float d = length(p - centre) / radius;
        float disc = 1.0 - smoothstep(0.9, 1.02, d);
        float rim = disc * smoothstep(0.55, 0.98, d);
        float shine = 1.0 - smoothstep(0.1, 0.28, length(p - centre - radius * float2(-0.35, 0.38)) / radius);
        col = lerp(col, float3(0.92, 1.0, 1.0), disc * 0.1 + rim * 0.42 + shine * disc * 0.75);
    }

    float sweep = frac(time * 0.07) * (aspect + 3.0) - 1.5;
    col += float3(1.0, 1.0, 1.0) * exp(-pow((p.x - sweep + p.y * 0.6) / 0.16, 2.0)) * 0.16;
    col += float3(0.62, 0.93, 1.0) * object.params.y * 0.22;
    return float4(toSrgb(col), 1.0);
}

float4 psPainted(Varyings input, bool front : SV_IsFrontFace) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    float3 sampled = map0.Sample(sampler0, input.uv).rgb;
    clipPlane(input.world);
    float3 base = object.extraA.x > 0.5 ? sampled : lerp(float3(1.0, 1.0, 1.0), input.color.rgb, object.flags.y);
    base = lerp(base, float3(0.34, 0.56, 0.74), object.extraA.y);
    float3 v = normalize(frame.camera.xyz - input.world);
    float3 n = normalize(input.normal) * (front ? 1.0 : -1.0);
    float3 key = normalize(float3(-0.42, 0.62, 0.66));
    float soft = clamp(dot(n, key) * 0.55 + 0.45, 0.0, 1.0);
    float3 sky = lerp(float3(0.5, 0.62, 0.62), float3(0.72, 0.86, 1.05), n.y * 0.5 + 0.5);
    float3 col = base * (sky * 0.78 + float3(0.95, 0.92, 0.86) * soft * soft);
    col += (1.0 - base) * float3(0.012, 0.024, 0.062);
    col += float3(0.55, 0.72, 1.0) * pow(max(dot(reflect(-key, n), v), 0.0), 16.0) * 0.22;
    col += float3(0.45, 0.75, 1.0) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.4;
    return float4(toSrgb(col), 1.0);
}

float3 phong(float3 normal, float3 view, float3 toward, float3 light, float3 diffuse) {
    float facing = saturate(dot(normal, toward));
    float3 halfway = normalize(toward + view);
    float fresnel = exp2((-5.55473 * saturate(dot(view, halfway)) - 6.98316) * saturate(dot(view, halfway)));
    float3 f = object.surface.rgb * (1.0 - fresnel) + fresnel;
    float shininess = object.extraA.y;
    float3 specular = f * 0.25 * (shininess * 0.5 + 1.0) * pow(saturate(dot(normal, halfway)), shininess);
    return light * facing * (diffuse + specular);
}

float4 psStage(Varyings input, bool front : SV_IsFrontFace) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    float3 baked = map1.Sample(sampler1, input.uv2).rgb;
    clipPlane(input.world);
    float4 color = surfaceColor(input);
    if (object.extraA.z > 0.5)
        color.rgb *= baked;
    float3 normal = normalize(input.normal) * (front ? 1.0 : -1.0);
    float3 view = normalize(frame.camera.xyz - input.world);
    float3 result = color.rgb * lerp(frame.ground.rgb, frame.ambient.rgb, normal.y * 0.5 + 0.5)
                  + phong(normal, view, frame.lightDirection.xyz, frame.lightColor.rgb, color.rgb)
                  + phong(normal, view, frame.lightDirection2.xyz, frame.lightColor2.rgb, color.rgb)
                  + object.extraB.rgb;
    return float4(applyFog(toSrgb(result), input.world), color.a);
}

float4 psPvToon(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    clipPlane(input.world);
    float4 color = surfaceColor(input);
    float3 normal = normalize(input.normal);
    float3 view = normalize(frame.camera.xyz - input.world);
    float3 toward = normalize(float3(2.0, 4.0, 3.0));
    float lit = clamp(dot(normal, toward) * 0.5 + 0.5, 0.0, 1.0);
    float3 shaded = pow(max(color.rgb, 0.0), 1.0 / 2.2) * map1.SampleLevel(sampler1, float2(lit, 0.5), 0.0).rgb;
    float spec = pow(max(dot(normal, normalize(toward + view)), 0.0), 28.0) * object.extraA.x;
    float rim = pow(1.0 - max(dot(normal, view), 0.0), 3.0) * object.extraA.y;
    shaded += spec + float3(0.58, 0.88, 1.0) * rim;
    return float4(applyFog(toSrgb(pow(max(shaded, 0.0), 2.2)), input.world), color.a);
}

float4 psPvWater(Varyings input) : SV_Target {
    object = loadObject(uint(input.index + 0.5));
    float time = object.extraA.x;
    float2 first = map0.Sample(sampler0, input.uv * 2.2 + float2(time * 0.05, time * 0.035)).rg * 2.0 - 1.0;
    float2 second = map0.Sample(sampler0, input.uv * 2.8 - float2(time * 0.04, -time * 0.045)).rg * 2.0 - 1.0;
    float2 ripple = (first + second) * 0.5;
    float3 normal = normalize(float3(ripple.x * 0.7, 1.0, ripple.y * 0.7));
    float3 view = normalize(frame.camera.xyz - input.world);
    float3 reflected = reflect(-view, normal);
    float2 uv = float2(atan2(reflected.x, reflected.z) / 6.2831853 + 0.5,
                       clamp(0.5 - reflected.y * 0.5, 0.02, 0.98));
    float3 mirrored = map1.SampleLevel(sampler1, uv, 0.0).rgb;
    float fresnel = pow(1.0 - max(dot(normal, view), 0.0), 1.8);
    float crest = smoothstep(0.18, 0.72, (ripple.x - ripple.y) * 0.7 + 0.45);
    float3 surface = lerp(float3(0.06, 0.58, 0.92), mirrored * 1.15, 0.45 + 0.45 * fresnel);
    float3 color = lerp(surface, float3(0.82, 0.99, 1.0), crest * 0.58);
    return float4(applyFog(toSrgb(color), input.world), 0.76);
}
