// All five meshes share the same rest frame. Work in centimetres and keep
// complexion, whiskers and small-scale roughness attached to the animated skin.
float3 p = BindPose.xyz;
float x = abs(p.x), h = p.z, depth = p.y;
float2 uv = UV.xy;
// The irises and pupils are separate UV islands from the sclera.
float eyeUV = max(step(.715,uv.x)*step(uv.y,.34),step(.80,uv.y));
float eyes = eyeUV*step(162.2,h)*step(h,164.8)*step(7.,depth)*step(x,4.3);
float face = smoothstep(148.,154.,h)*smoothstep(1.,6.,depth)*(1-eyes);
float2 q = uv*float2(1640.,1800.);
float2 dx = max(fwidth(q),.001);
float fade = 1-smoothstep(.55,3.5,max(dx.x,dx.y));
float3 seed = frac(floor(q).xyx*float3(.1031,.1030,.0973));
seed += dot(seed,seed.yzx+33.33);
float2 grain = frac((seed.xx+seed.yz)*seed.zy)-.5;
float3 base = Albedo.rgb;
float3 n = Detail.xyz;
float lip = (1-smoothstep(.74,1.16,length(float2(x*.39,(h-158.35)*1.62))))*face;
float jaw = smoothstep(150.8,153.5,h)*(1-smoothstep(158.2,160.1,h-.61*x))*(1-smoothstep(6.,7.7,x));
float moustache = (1-smoothstep(2.1,2.9,x))*smoothstep(158.65,159.07,h)*(1-smoothstep(159.32,160.03,h+.26*x));
float whisker = face*max(jaw,moustache)*(1-lip);
// Feather the edge baked into the beard texture with the colour of the
// adjacent skin. Retain the fine beard grain over the jaw and chin.
float3 soft = Texture2DSampleBias(Complexion,ComplexionSampler,uv,3.25).rgb;
float cheeks = face*smoothstep(2.,3.6,x)*(1.-smoothstep(5.6,7.,x))*(1.-smoothstep(161.,162.6,h));
base = lerp(base,soft,cheeks*.53);
base = lerp(base,float3(.46,.215,.145),cheeks*.21);
float temple = length(float2((x-3.05)*.49,(h-163.45)*.9));
float socket = (1-smoothstep(.38,1.42,temple))*face;
float flush = exp(-.32*pow(abs(h-161.6),2.)-.19*pow(abs(x-4.12),2.))*face;
float shine = face*(1-smoothstep(1.,2.6,x))*smoothstep(160.,162.5,h);
float luminance = dot(base,float3(.28,.6,.12));
float pigment = saturate((.20-luminance)*7.);
float3 skin = base*float3(.735,.718,.696);
skin *= 1. + (base-.19)*.12 + fade*.075*grain.x;
skin *= lerp(1.,float3(1.11,.89,.86),flush+.6*lip);
skin *= 1.-.16*socket;
skin *= 1.-whisker*(.135+.23*pigment+.22*grain.y*fade);
float2 pores = grain*fade*(.068+.105*whisker);
BumpNormal = normalize(float3(n.xy*1.13+pores,n.z));
GlossRough = clamp(.55 + .065*whisker - .135*shine - .105*lip + .077*grain.y*fade,.34,.77);
Reflectance = .32+.035*shine;
Transmission = float3(.265,.116,.077)*saturate(luminance*3.2)*(1.-.64*whisker);
Density = .925-.115*flush;
EyeLight = 0.;
if(eyes>.5) {
    float2 iris = float2(p.x-sign(p.x)*3.04,p.z-163.48)/.621;
    float radius = length(iris);
    float rays = .5+.5*sin(41.*atan2(iris.y,iris.x)+11.*radius);
    float3 brown = float3(.127,.064,.026)*(.62+.58*rays);
    brown *= 1.-.75*smoothstep(.68,1.,radius);
    brown = lerp(float3(.004,.0025,.002),brown,smoothstep(.34,.46,radius));
    skin = lerp(brown,base*float3(.98,1.07,1.08),smoothstep(.87,1.04,radius));
    float2 glint = iris-float2(.32,.39);
    float sky = exp(-dot(glint,glint)*79.)+.13*exp(-dot(glint,glint)*9.);
    EyeLight = skin*.081 + float3(.72,.82,.96)*sky*.48;
    BumpNormal = float3(0,0,1);
    GlossRough = .121;
    Reflectance = .55;
    Transmission = 0.;
    Density = 1.;
}
return max(0.,skin);
