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
float rough = BaseRough;
float relief = .36;
float pool = 0;
Occlusion = 1;
BumpNormal = float3(0,0,1);
SignalGlow = 0.;

if (kind == 18 || kind == 19) {
    // Half a cycle per approach, ending with amber and a shared all-red interval.
    float phase = frac(Seconds/32. + (kind==18 ? .5 : 0.))*32.;
    float stop = step(15., phase);
    float amber = step(12.,phase)*(1.-stop);
    float go = 1.-stop-amber;
    float active = c.g>.8 ? go : c.g>.12 ? amber : stop;
    SignalGlow = c*active*8.;
    c = c*.062+.007;
    rough = .16;
    relief = 0.;
} else if (kind == 17) {
    float corner = smoothstep(.157,.194,p.z);
    float chip = smoothstep(.196,.255,grain*.78+aggregate*.49+stain*.2+.037*corner);
    float mud = 1.-smoothstep(.014,.145,p.z);
    c *= (.51+.37*wear+.83*grain)*(1.-.4*mud);
    c = lerp(c,float3(.159,.136,.114)*(.55+2.3*grain),chip*.86);
    rough = lerp(.53,.87,chip);
    relief = 1.36;
    Occlusion = 1.-.32*mud;
} else if (kind == 20) {
    float dark = saturate((macro-.05)*3.5+stain*.62);
    pool = smoothstep(.49,.64,dark+.58*aggregate);
    c *= (.69+.5*wear)*(1.-.42*dark);
    rough = lerp(.71,.17,pool);
    relief = .84;
} else if (kind == 3 || kind == 10) {
    pool = smoothstep(.144,.21,macro*.48 + aggregate*.74 + stain*.13);
    rough = lerp(.58 + .21*wear,.105,pool);
    c *= (.7 + .48*wear)*(1-.38*pool);
    relief = .69;
} else if (kind == 12) {
    float paint = smoothstep(.082,.23,grain+.84*aggregate+.29*macro);
    c = lerp(aggregate*.34,c*.72,.12+.83*paint);
    rough = .67;
    relief = 1.25;
} else if (kind == 15) {
    // Stable plot-to-plot paint variation and rain running down the plaster.
    float2 plot=floor((p.xy+float2(1,1))/12);
    float age=frac(sin(dot(plot,float2(13.31,79.21)))*2731.57);
    float2 wall=float2(p.x+p.y,-p.z);
    float rain=Texture2DSample(Patina,PatinaSampler,wall*float2(.27,.061)).g;
    float plaster=smoothstep(.06,.24,dot(c,float3(.27,.57,.16)));
    float3 paint=lerp(float3(.78,.91,.90),float3(1.15,.91,.73),age);
    c*=lerp(1,paint,plaster)*(.78+.34*saturate(3.*rain));
    rough=lerp(.42,.87,plaster);
    relief=.84;
} else if (kind == 8) {
    float lower = 1-smoothstep(.1,3.7,p.z);
    c *= (.73+wear*.48)*(1-lower*(.11+.27*(1-wear)));
    rough = clamp(rough + .14*(wear-.6),.16,.94);
    relief = .65;
} else if (kind == 9 || kind == 7) {
    relief = 0;
} else {
    c *= .88+.19*wear;
    relief *= saturate(rough*1.4);
}
float2 stepUV = float2(.0023,0);
float2 grad = float2(Texture2DSample(Asphalt,AsphaltSampler,fineUV+stepUV.xy).g,
                     Texture2DSample(Asphalt,AsphaltSampler,fineUV+stepUV.yx).g) - grain;
float2 slope = grad*relief;
if (kind==3) {
    // Normal textures arrive through the sRGB image loader.
    float2 n = Texture2DSample(Relief,ReliefSampler,SurfaceUV).rg;
    n = 1.055*pow(max(n,.001),1./2.4)-.055;
    slope += (n-.5)*float2(1.12,-1.12);
} else if (kind==10 || kind==20) {
    // The plaza survey is oriented along the original X/Z axes. Recover
    // rounded shoulders from the dark mortar and retain the stone grain.
    float2 dp = float2(.0021,.0014);
    float4 sampleHeight = float4(
        Texture2DSample(Relief,ReliefSampler,SurfaceUV+float2(dp.x,0)).g,
        Texture2DSample(Relief,ReliefSampler,SurfaceUV-float2(dp.x,0)).g,
        Texture2DSample(Relief,ReliefSampler,SurfaceUV+float2(0,dp.y)).g,
        Texture2DSample(Relief,ReliefSampler,SurfaceUV-float2(0,dp.y)).g);
    float4 height = smoothstep(.068,.239,sampleHeight);
    slope += .34*float2(height.z-height.w,height.y-height.x);
    float joint = 1-smoothstep(.047,.16,AlbedoRGB.g);
    Occlusion = 1-.39*joint;
    c *= 1-.22*joint;
    rough += .09*joint;
}
BumpNormal = normalize(float3(slope*(1-.986*pool),1));
GlossRough = clamp(rough + (grain-.09)*.42*(1-pool),.068,1.);
return max(c,0);
