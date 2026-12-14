// UVs on branches follow the limb circumference and arc length.
float3 bark=Texture2DSample(Bark,BarkSampler,UV).rgb;
float2 ridges=Texture2DSample(BarkNormal,BarkNormalSampler,UV).rg*2-1;
float leaf=saturate(Attributes.x);
float vein=1-smoothstep(.005,.037,abs(UV.x-.5));
float3 green=lerp(float3(.048,.108,.019),float3(.196,.238,.043),Variation.y);
green*=Variation.x*(.84+.22*UV.y+.32*vein);
float3 wood=bark*float3(.87,.83,.76)*Variation.x;
ShadeNormal=normalize(float3(ridges*.91*(1-leaf),1));
Transmission=green*leaf*.86;
return lerp(wood,green,leaf);
