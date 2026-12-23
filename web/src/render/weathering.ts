// What years outdoors do to plaster, stone and painted concrete: a photographed
// grain in place of flat colour, blotches, streaks where rain runs down, and
// dust splashed up from the ground. Needs `asphaltMap`, whose aggregate serves
// for any rough surface once it is divided by its own average. That leaves
// nothing at a distance, where the mipmaps are down to the average too.
export const WEATHER_GLSL = `
vec2 wSlope=vec2(0.);
float wGrain(vec2 at){return texture2D(asphaltMap,at).g/(textureLod(asphaltMap,at,9.).g+.004);}
/**
 * at: metres along the face and up it. wall: 1 upright, 0 lying flat.
 * foot: metres above the ground.
 */
vec3 weathered(vec3 c,vec2 at,float wall,float foot){
  float fine=wGrain(at*.55),
    broad=wGrain(mat2(.8,.6,-.6,.8)*at*.061+.37),
    run=wGrain(vec2(at.x*.23,at.y*.017)+.71);
  float grit=clamp(fine,.35,1.8)-1.,blotch=clamp(broad,.4,1.7)-1.;
  c*=1.+.3*grit+.24*blotch;
  float streak=wall*smoothstep(.95,1.45,run+.18*grit);
  c*=mix(vec3(1.),vec3(.7,.68,.64),.62*streak);
  // Lime and damp take the colour out of paint in patches.
  c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(1.05,1.,.92),.22*smoothstep(-.1,.5,blotch));
  float splash=wall*(1.-smoothstep(.03,.62+.3*blotch,foot));
  c=mix(c,vec3(.2,.155,.105)*(.75+.5*fine),.42*splash);
  float close=1.-smoothstep(.004,.02,fwidth(at.x)+fwidth(at.y));
  wSlope=close>0.?close*.34*vec2(fine-wGrain((at+vec2(.02,0.))*.55),fine-wGrain((at+vec2(0.,.02))*.55)):vec2(0.);
  return c;
}`;

/**
 * Tips the normal by wSlope. `face` is the unperturbed normal in the world's
 * axes, from which the direction along the wall follows.
 */
export const WEATHER_NORMAL = (face: string) => `
{
  vec3 flat_=abs(${face}.y)>.6?vec3(wSlope.x,0.,wSlope.y)
    :vec3(${face}.z,0.,-${face}.x)*wSlope.x+vec3(0.,wSlope.y,0.);
  normal=normalize(normal+(viewMatrix*vec4(flat_,0.)).xyz);
}`;

/**
 * Years of sun on distemper, taking the strongest colours furthest. c: linear
 * colour. least: how far even the quietest go, 0..1.
 */
export const FADE_GLSL = `
vec3 faded(vec3 c,float least){
  float vivid=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
  return mix(c,vec3(dot(c,vec3(.299,.587,.114)))*vec3(1.11,1.01,.84),
    min(.86,least+.62*smoothstep(.12,.55,vivid)));
}
`;
