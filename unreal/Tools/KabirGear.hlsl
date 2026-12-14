// Boot scuffs, creasing on the leather sling and gathered denim at the knees.
float3 p = BindPose.xzy*.01;
float2 coord = Leather>.5 ? float2(p.x+.37*p.z,p.y)*3.5 :
    float2(.5+(abs(p.x)-.09)*4.2+p.z*.62,1.-(.036+(p.y-.14)*.91));
float3 grain = Texture2DSample(Fabric,FabricSampler,coord).rgb;
float2 d = float2(.0014,0);
float2 relief = float2(Texture2DSample(Fabric,FabricSampler,coord+d).g,
                       Texture2DSample(Fabric,FabricSampler,coord+d.yx).g)-grain.g;
float3 rgb = Albedo.rgb;
float3 n = Detail.xyz;
Metal = 0.;
if(Leather>.5){
    float strap = smoothstep(.78,.87,p.y)*(1-smoothstep(.24,.32,abs(p.x)));
    float toe = (1-smoothstep(.018,.16,p.y)) * smoothstep(.047,.128,p.z);
    float3 hide = grain*float3(.94,1.12,1.23);
    rgb = lerp(rgb*float3(.74,.72,.75),hide,.51*strap);
    rgb *= saturate(.63+grain.g*6.);
    rgb += toe*float3(.043,.032,.021);
    float panel = smoothstep(.127,.163,-p.z)*smoothstep(1.01,1.055,p.y)*(1.-smoothstep(1.20,1.245,p.y));
    float seam = abs(p.y-1.164-(p.x+.03)*.36+1.2*(p.x+.03)*(p.x+.03));
    float tape = 1.-smoothstep(.004,.009,seam);
    float teeth = step(-.1,sin(p.x*980.))*(1.-smoothstep(.001,.004,seam));
    float stitch = step(-.3,sin(p.x*870.))*(1.-smoothstep(.0008,.0024,abs(seam-.011)));
    rgb *= 1.+panel*(.55-1.25*tape);
    rgb += float3(.37,.24,.12)*panel*(teeth+.42*stitch);
    float watch = smoothstep(.55,.6,abs(p.x)) * step(.87,UV.x)*step(.52,UV.y);
    GlossRough = clamp(.47+.19*toe-1.1*grain.g-.23*watch,.16,.66);
    Metal = saturate(.6*watch+.79*panel*teeth);
}else{
    float folds = smoothstep(.09,.18,p.y)*(1.-smoothstep(.68,.84,p.y));
    rgb *= float3(.99,1.07,1.18)*lerp(1.,clamp(.48+grain.g*12.,.55,1.78),folds);
    rgb += folds*grain*.12;
    GlossRough = clamp(.84-grain.g*.78,.62,.86);
}
BumpNormal = normalize(float3(n.xy*1.25 + relief*1.47, n.z));
return rgb;
