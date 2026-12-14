// World-space wear in metres. Authored albedo and UVs carry the signage and masonry.
float3 p = WorldPos.xyz * .01;
float2 q = p.xy + p.z * float2(.57,.81);
float2 fineUV = q * .81;
float grain = Texture2DSample(Asphalt, AsphaltSampler, fineUV).g;
float stain = Texture2DSample(Patina, PatinaSampler, q / 5.6).g;
float aggregate = Texture2DSample(Patches, PatchesSampler, q / 2.15).g;
float macro = Texture2DSample(Asphalt, AsphaltSampler, q / 24.5).g;
float3 c = AlbedoRGB.rgb * Tint.rgb;
int kind = (int)round(SurfaceId);
float wear = saturate((stain-.06)*3.3);
float rough = .75;

float pool = 0;
Occlusion = 1;
BumpNormal = float3(0,0,1);

if (kind == 1 || kind == 6) {
    // Fort retains rain in irregular patches between the tyre tracks.
    float2 lane = abs(frac((p.xy+float2(42,36))/float2(84,72))-.5)*float2(84,72);
    float offset = min(lane.x,lane.y);
    float track = smoothstep(.14,.50,abs(frac((offset+.2)/1.87)-.5)*1.87);
    // Coherent depressions a few metres wide, with worn edges and drier tracks.
    float2 cell = q * float2(.34,.57) + (aggregate-.12)*.48;
    float2 f = frac(cell);
    f = f*f*(3-2*f);
    float h = dot(floor(cell),float2(17,67));
    float4 rand4 = frac(sin(h+float4(0,17,67,84))*4529.54);
    float hollow = lerp(lerp(rand4.x,rand4.y,f.x),lerp(rand4.z,rand4.w,f.x),f.y);
    float damp = saturate(.11 + hollow*.69 + (macro-.085)*.64 + (aggregate-.11)*.35);
    if (kind == 1) {
        pool = smoothstep(.64,.706,damp + .044*track);
        float shoulder = smoothstep(3.5,7.5,offset);
        float3 dust = float3(1.02,.93,.83)*aggregate;
        c = lerp(c*float3(.81,.88,.96),dust,.28+.35*shoulder);
        float2 cut = q*float2(.22,.36) + .038*grain + .087*stain;
        float2 gap = abs(frac(cut)-.5);
        float joint = smoothstep(.491,.499,max(gap.x,gap.y));
        float batch = Texture2DSample(Asphalt,AsphaltSampler,(floor(cut)+.5)*.123).g;
        float repair = smoothstep(.058,.14,batch);
        c *= (.67+.32*track)*(1-.54*damp)*(1-.37*pool);
        c *= (1-repair*(.28+.55*joint))*clamp(.44+3.8*aggregate,.39,1.26);
        rough = lerp(.85-.31*damp+.08*repair-.33*(aggregate-.1),.095,pool);
    } else {
        c *= .67 + .38*wear + .65*grain;
        rough = .59 + .18*wear;
    }
} else if (kind == 2) {
    // Wet fringe at the waterline, dry ridges above it.
    float wet = 1-smoothstep(-1.52,-.65,p.z+macro*.8);
    c *= float3(.96,.88,.82)*(.77+1.8*grain+.60*macro)*(1-.52*wet);
    rough = lerp(.92,.24,wet);
}
// The scan covers two metres of road or a wider patch of compacted sand.
// DirectX normal maps use the same axes as the projected ground tangent basis.
float2 scanUV = p.xy / (kind==2 ? 3.4 : 2.);
float3 colorScan = Texture2DSample(ScanColor,ScanColorSampler,scanUV).rgb;
float2 detailNormal = Texture2DSample(ScanNormal,ScanNormalSampler,scanUV).rg*2-1;
float2 arm = Texture2DSample(ScanARM,ScanARMSampler,scanUV).rg;
float2 slope = detailNormal * (kind==2 ? .84 : .94);
float wetness = pool;
if (kind==2) {
    float2 dunes = Texture2DSample(Relief,ReliefSampler,SurfaceUV).rg;
    slope += (1.055*pow(max(dunes,.001),1./2.4)-.555)*float2(1.06,-1.06);
    c *= clamp(.48 + colorScan*float3(2.85,3.43,4.6),.39,1.47);
    wetness = 1-smoothstep(-1.52,-.65,p.z+macro*.8);
} else {
    float grit = dot(colorScan,float3(.32,.56,.12));
    float strength = kind==6 ? .31 : .66;
    c *= lerp(1,clamp(.26+grit*13,.27,2.9),strength*(1-pool));
    c += saturate(colorScan-.115)*.26*(1-pool);
    if (kind==6) slope *= .52;
}
Occlusion = lerp(arm.r,1,wetness);
GlossRough = clamp(rough + (arm.g-.75)*.42*(1-wetness),.07,1.);
BumpNormal = normalize(float3(slope*(1-.986*wetness),1));
return max(c,0);
