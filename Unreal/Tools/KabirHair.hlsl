// The original strand sheet supplies both the coverage and the strand flow.
float side = frac(4.*UV.x)/.88;
float fringe = sin(UV.x*1860.+.77*sin(UV.y*11.+UV.x*190.));
float edge = smoothstep(.0,.18,min(side,1.-side)+.05*fringe);
float a = Mask * (.46+.54*edge) + fringe*.13;
float strand = smoothstep(.16,.9,a);
float warmth = smoothstep(158.,178.,BindPose.z);
float3 c = Strands.rgb * lerp(float3(.34,.34,.36),float3(.61,.64,.67),warmth);
GlossRough = .67 + .14*(1.-strand);
ShadeNormal = normalize(float3(fringe*.18,.08*sin(200.*UV.y),Side));
Scatter = (float3(.005,.0031,.002) + .155*c) * (.62+warmth*.83)*(.92+.34*fringe);
Coverage = saturate((a-.30)*1.46);
return c*(.64+.37*strand+.32*fringe);
