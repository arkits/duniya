// The nearest-filtered texture stores a 128-square block per pose.
float2 uv = VertexID.xy;
float a,b,t;
if (PoseIndex > 3.5) {
    float stepIndex = frac(Phase)*8.;
    a = 4+floor(stepIndex);
    b = a==11 ? 4 : a+1;
    t = frac(stepIndex);
} else {
    a = fmod(PoseIndex+1,3);
    b = fmod(PoseIndex+2,3);
    t = 0;
}
float3 rest = Texture2DSampleLevel(Motion,MotionSampler,float2(uv.x,(uv.y+PoseIndex)/12.),0).xyz;
float3 d1 = Texture2DSampleLevel(Motion,MotionSampler,float2(uv.x,(uv.y+a)/12.),0).xyz-rest;
float3 d2 = Texture2DSampleLevel(Motion,MotionSampler,float2(uv.x,(uv.y+b)/12.),0).xyz-rest;
float3 offset = 0;
if (PoseIndex>3.5) {
    offset=lerp(d1,d2,t);
} else {
    float beat=Seconds*(.91+.46*Phase)+Phase*6.283;
    bool seated=PoseIndex>2.5;
    if(!seated)
        offset=d1*(.058+.054*sin(beat))+d2*(.044+.042*sin(beat*1.78+.8));
    // Gradual falloff below the ribcage holds the hips, hands and shoes still.
    float shoulder=seated?.88:1.47;
    float chest=smoothstep(shoulder-.57,shoulder,rest.y);
    offset.y+=chest*.006*sin(beat*1.58);
    offset.z+=chest*(seated?.023:.009)*sin(beat*.64);
    float glance=.31*sin(beat*.87)*smoothstep(.08,.57,cos(beat*.44));
    float2 direction=rest.xz-float2(0,seated?.086:.025);
    float2 turned=mul(float2x2(cos(glance),-sin(glance),sin(glance),cos(glance)),direction);
    offset.xz+=(turned-direction)*smoothstep(shoulder-.035,shoulder+.17,rest.y);
}
return offset.xzy*100;
