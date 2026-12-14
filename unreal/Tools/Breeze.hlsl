// Centimetres of sway, anchored at the trunk and increasing towards the tips.
float3 p=WorldPos.xyz*.01;
float gust=sin(p.x*.64+p.y*.31-Seconds*1.35)+.34*sin(p.y*1.23+Seconds*2.02);
float flutter=sin(p.x*7+p.z*5+Seconds*4.6)*Attributes.x;
float bend=saturate(Attributes.y);
return float3(2.4*gust+.38*flutter,1.13*gust,.36*gust+.78*flutter)*bend;
