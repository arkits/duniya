// The body carries its own transparent window shell. Preserve a view through
// the cabin at normal incidence and build up reflection at grazing angles.
float grazing = pow(1-saturate(abs(dot(normalize(ViewDir.xyz),normalize(PanelNormal.xyz)))),4);
float film = Texture2DSample(Patina,PatinaSampler,Local.xy*float2(2.8,.53)).g;
float speck = Texture2DSample(Asphalt,AsphaltSampler,Local.xy*2.3).g;
float dust = saturate(film*.56 + speck*.39);
Coverage = saturate(.34 + .53*grazing + .33*dust);
GlossRough = .054 + dust*.34;
return lerp(Tint.rgb*float3(.55,.73,.65),float3(.21,.167,.121),.3*dust);
