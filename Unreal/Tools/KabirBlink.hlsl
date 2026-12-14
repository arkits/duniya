// Deform just the eyelid loops. Keep the corneas, brow, lashes' outer
// corners and bridge of the nose out of the moving band.
float3 p = Rest.xyz;
float across = (abs(p.x)-3.07)/1.54;
float y = p.z-163.37;
float weight = (1-smoothstep(.55,1.03,abs(across))) * (1-smoothstep(.58,1.17,abs(y)));
weight *= smoothstep(8.85,9.73,p.y)*(1-max(step(.715,UV.x)*step(UV.y,.34),step(.80,UV.y)));
float seal = -.17-.04*across;
float dz = clamp(seal-y,-.82,.32);
return float3(0.,.185,dz)*weight*Blink;
