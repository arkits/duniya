// UV2 and UV3 are fixed to the chassis. Blend two projections so the roof
// and bonnet get the same scale of dirt as the sides without pole streaks.
int kind = (int)round(SurfaceId);
float2 coat = kind==14 ? Finish.xy : float2(Metal,kind==13 ? .285 : BaseRough);
float3 c = BaseTint.rgb;
float up = smoothstep(.6,.97,abs(PanelNormal.z));
float2 uv = Local.xy;
float2 top = Deck.xy;
float grit = lerp(Texture2DSample(Asphalt,AsphaltSampler,uv*.79).g,
                  Texture2DSample(Asphalt,AsphaltSampler,top*.79).g,up);
float streak = lerp(Texture2DSample(Patina,PatinaSampler,uv*float2(2.15,.32)).g,
                    Texture2DSample(Patina,PatinaSampler,top*1.13).g,up);
float2 grain = lerp(Texture2DSample(Asphalt,AsphaltSampler,uv*4.9).rg,
                    Texture2DSample(Asphalt,AsphaltSampler,top*4.9).rg,up);
float low = 1-smoothstep(.1,.72,uv.y);
float rubber = smoothstep(.6,.8,coat.y);
float chrome = smoothstep(.58,.91,coat.x);
float enamel = kind==13 ? 1 : (1-chrome)*(1-smoothstep(.22,.49,coat.y));
float dust = saturate(.018 + .49*grit + .32*streak + .12*grain.g);
float grime = saturate(dust*(.22 + .36*up + 2.5*low))*(1-.41*rubber);
float3 roadFilm = float3(.14,.097,.064);
MetallicOut = coat.x*(1-grime);
GlossRough = clamp(coat.y + grime*.46 + .09*(streak-.13),.075,.95);
ClearLayer = saturate(enamel*.94 + chrome*.16)*(1-saturate(2.4*grime));
LayerRough = clamp(.095 + .17*streak + .11*grit + .52*grime,.08,.75);
float2 relief = (grain-float2(.13,.12))*(.034+.21*rubber+.09*grime);
BumpNormal = normalize(float3(relief,1));
return lerp(c*float3(.88,.9,.94)*(1-.16*streak),roadFilm,grime);
