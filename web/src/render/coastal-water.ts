// Shared by the open sea, the moving breakers and the film of water left
// behind on the sand. The same viewing direction must meet the same sky.
export const TWILIGHT = `
uniform sampler2D afterglow;
vec3 twilight(vec3 d){
  // The dusk photo isn't panoramic. Sweep it once per hemisphere using
  // the continuous east-west component, with a soft turn at either end.
  float u=.5+asin(.99*d.x)/3.14159265;
  vec2 uv=vec2(u,clamp(d.y*1.65+.025,.005,.995));
  return texture2D(afterglow,uv).rgb*vec3(.72,.77,.88);
}
`;

export const CITY_REFLECTIONS = `
vec3 cityReflections(vec3 eye,float chop,float ripple){
  float angle=atan(eye.x,eye.z);
  // Interrupted columns of light in the direction of the distant quays.
  float spread=angle*94.+chop*3.1+1.68*sin(17.*angle)+1.14*sin(29.*angle);
  float lamps=pow(.5+.5*sin(spread),8.)*(.60+.40*sin(21.*angle+1.3));
  float gleam=smoothstep(.61,.92,ripple)*lamps*smoothstep(.004,.06,eye.y);
  return vec3(.34,.172,.071)*gleam;
}`;
