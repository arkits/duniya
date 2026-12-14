// Two crossing wind directions and a slower swell break the reflection into bands.
float2 p = WorldPos.xy*.01;
float time = Seconds;
float2 a = p*float2(.065,.28) + time*float2(.012,.047);
float2 b = mul(float2x2(.87,-.49,.49,.87),p)*float2(.21,.76) - time*float2(.021,.065);
float2 waves = Texture2DSample(Breeze,BreezeSampler,a).rg +
               Texture2DSample(Breeze,BreezeSampler,b).gr;
float swell = sin(p.x*.37+p.y*1.22+time*1.37)+.48*sin(p.y*2.1-p.x*.93+time*2.);
float2 slope = (waves-.19)*float2(.69,1.35)+float2(.02,.066)*swell;
Ripple=normalize(float3(slope,1));
return float3(.006,.047,.059)*(.86+.13*swell);
