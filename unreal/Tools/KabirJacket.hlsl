// Sample the fabric in the unposed garment frame; seams follow the skeleton.
float3 rest = BindPose.xzy * .01;
float2 backUV = float2(.5 + rest.x*2.38, 1-(rest.y-.964)*1.91);
float2 armUV = float2(.5 + rest.z*3.4, abs(rest.x)*2.25-.3);
float arm = smoothstep(.18,.236,abs(rest.x));
float front = smoothstep(.014,.056,rest.z);
float2 chestUV = float2(.5+rest.x*2.52, 1-(rest.y-.955)*1.85);
float3 weave = lerp(Texture2DSample(Twill,TwillSampler,lerp(backUV,chestUV,front)).rgb,
                   Texture2DSample(Twill,TwillSampler,armUV).rgb,arm);
float wash = sqrt(clamp(10*Cloth.g,.25,2.15));
float3 denim = weave*float3(1.72,1.83,1.86)*wash*(1+.32*smoothstep(1.23,1.48,rest.y));
float3 indigo = lerp(denim,Cloth.rgb*float3(.23,.31,.58),.34*front*(1-arm));
float tee = step(.66,UV.x)*step(UV.y,.295);
float3 cotton = Cloth.rgb*float3(1.34,1.37,1.49);
float2 yarn = sin(UV.xy*float2(1820,2150)*6.283);
float lod = 1-smoothstep(.22,.69,length(fwidth(UV.xy))*1800.);
BumpNormal = normalize(float3(Detail.xy*1.42+.081*lod*yarn,Detail.z));
GlossRough = clamp(.82 - .61*weave.g+.035*lod*yarn.y,.48,.88);
return lerp(indigo,cotton,tee);
