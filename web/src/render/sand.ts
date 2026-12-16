// x is the compressed sand height, yz its gradient in the beach plane.
export const SAND_PRINTS = `
float printHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
// Soft heel and forefoot impressions, each with a displaced rim.
vec3 pit(vec2 q, vec2 radii){
  vec2 dv=q/(radii*radii);
  float e=dot(q,dv);
  // Flatten the compressed sole and bank sand around its edge.
  float a=exp(-e*e),b=exp(-.56*e);
  return vec3(.49*b-a,2.*dv*(2.*e*a-.2744*b));
}
vec3 footprints(vec2 p){
  vec3 acc=vec3(0.);
  // Three overlapping paths; stagger alternate feet across each
  // line of travel. A slight meander keeps groups from marching.
  for(int i=0;i<3;i++){
    float angle=i==0?.07:i==1?-.38:1.9;
    vec2 along=vec2(sin(angle),cos(angle)),across=vec2(along.y,-along.x);
    vec2 t=vec2(dot(p,across),dot(p,along))+float(i)*5.18;
    float lane=floor(t.x/1.04);
    float stepLength=.49+.18*printHash(vec2(lane,angle));
    float stepId=floor(t.y/stepLength+printHash(vec2(lane,5.)));
    vec2 id=vec2(lane,stepId);
    float r=printHash(id+angle),side=mod(stepId,2.)*2.-1.;
    float x=(lane+.5)*1.04+.20*sin(stepId*.24+lane*9.)+side*.105;
    vec2 q=vec2(t.x-x,(fract(t.y/stepLength+printHash(vec2(lane,5.)))-.5)*stepLength);
    if(abs(q.x)>.27||r<.16)continue;
    q.x-=q.y*(.14*side+.34*r-.17);
    vec3 h=pit(q-vec2(.005*side,.055),vec2(.067,.105))+
      .92*pit(q+vec2(.008*side,.082),vec2(.055,.073));
    acc+=vec3(h.x,across*h.y+along*h.z)*(.39+.62*r);
  }
  return acc;
}
`;
