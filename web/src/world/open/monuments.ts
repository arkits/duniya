// Original, compressed exteriors for the map pins. Local +Z faces the
// entrance. Bake the parts into a single vertex-coloured draw per site, with
// a finish number in the unused UV channel.
import {
  bandraStation,
  kanheri,
  STONE,
  GLASS,
  CLIFF,
  PAVING,
  TILE_ROOF,
  LAMP,
} from "./heritage.ts";
import { patchShader } from "../../render/patch-shader.ts";
import { windTime } from "../../render/breeze.ts";
import { stocktake } from "../../physics/shelves.ts";
import type { Lot, Run, Shelf } from "../../physics/shelves.ts";
import { stalls } from "./district-layout.ts";
import { DRAIN, PLASTER } from "./bazaars.ts";
import { YARD, yardColour } from "./station-yard.ts";
import { districtBuilders } from "./districts.ts";
import { props } from "./district-props.ts";
import { bandraPlatforms, bookingArch, stationClock } from "./bandra.ts";
import { seaWalls } from "./causeway.ts";
import { TILE } from "./geo.ts";
import { courts, forecourt, GARLAND } from "./forecourts.ts";
import { airfield } from "./airfield.ts";
import { airportBuilders } from "./airport.ts";
import { aircraftBuilders } from "./aircraft.ts";
import { buildCricket, cricketColour } from "./cricket.ts";
import { terminus } from "./csmt.ts";
import { powai } from "./pier.ts";
import { ACROSS } from "./rail-net-mesh.ts";
import { GAUGE } from "./rail-track.ts";
import { BALLAST, TRACK, railway } from "./railway.ts";
import { HALF } from "./juhu-airfield.ts";
import { RUNWAY } from "./juhu-mesh.ts";
import { CAUSEWAY, STAIRS, summitPlanters } from "./landmarks.ts";
import * as T from "three";
import type { Tile } from "../../types/open-world.ts";
import { withSamples } from "./samples.ts";
import { finish, type Steps } from "./steps.ts";

type Workshop = ReturnType<typeof workshop>;

const GOLD = 3,
  MOON = 4,
  SCREEN = 5,
  BEACON = 38,
  CAB = 39;
const limestone = 0xe6dcc0,
  basalt = 0x746658,
  slate = 0x343b42,
  blue = 0x244353,
  gilt = 0xf6b338;
const tau = Math.PI * 2;

export const monumentShader = {
  pars: "varying vec3 vLocal, vFace; varying float vFinish; varying vec2 vBoard; uniform float breeze;",
  vertex: `vLocal=position; vFace=normal; vFinish=floor(uv.x); vBoard=vec2(fract(uv.x)*2.,uv.y);
    if(vFinish==${GARLAND}.){
      float gust=sin(1.91*breeze+.89*position.z)+.34*sin(3.3*breeze+position.x);
      transformed.x+=.083*uv.y*gust;
      transformed.y+=.0035*uv.y*gust*gust;
    }else if(vFinish==26.){
      float wave=.11*sin(breeze*1.8+position.z*.57)+.09*cos(breeze*.8+position.x*.33);
      transformed.x+=wave*max(position.y-3.,0.)*.34;
      transformed.y+=wave*smoothstep(3.,8.,position.y);
    }else if(vFinish==27.){
      float loose=1.-uv.y;
      float gust=sin(2.4*breeze+.8*position.x+position.z-.8*loose);
      transformed.z+=loose*(.154*gust+.036*sin(4.6*breeze+7.*position.x));
      transformed.y+=loose*loose*.047*gust*gust;
    }else if(vFinish==28.){
      float lift=1.-smoothstep(.12,.78,uv.y);
      float gust=sin(2.1*breeze+position.z*.7+position.x);
      transformed.x+=.046*lift*gust;
      transformed.y+=.029*lift*gust;
    }`,
  color: `
    float finish=floor(vFinish+.5);
    vec2 p=vec2(dot(vLocal.xz,vec2(vFace.z,-vFace.x)),vLocal.y);
    float patina=oNoise(vLocal.xz*1.6+vLocal.y*.47);
    float detail=1.-smoothstep(.08,.38,fwidth(p.x)+fwidth(p.y));
    vec3 paint=vColor.rgb;
    if((finish>=10.&&finish<26.)||(finish>=40.&&finish<44.)||(finish>=48.&&finish<60.)){
      float id=finish<26.?finish-10.:finish<48.?finish-24.:finish-28.;
      vec2 cell=vec2(mod(id,4.),7.-floor(id*.25));
      paint=texture2D(boards,(cell+.01+vBoard*.98)*vec2(.25,1./8.)).rgb;
    }else if(finish==60.||finish==61.){
      vec2 q=vLocal.xz;
      vec2 edge=abs(fract(q/8.)-.5);
      float close=1.-smoothstep(.09,.35,fwidth(q.x)+fwidth(q.y));
      float joint=smoothstep(.493,.5,max(edge.x,edge.y));
      float grit=oNoise(q*18.);
      paint*=.79+.26*patina+.16*close*(grit-.5);
      if(finish==60.)paint*=.93+.13*oHash(floor(q/8.))-.35*close*joint;
    }else if(finish==27.){
      paint*=.9+.1*sin(27.*vLocal.x);
      paint=mix(paint,vec3(.84,.72,.53),.52*(1.-smoothstep(.016,.032,abs(vBoard.y-.09))));
    }else if(finish==28.){
      float seam=smoothstep(.44,.495,abs(vBoard.x-.5));
      float trim=1.-smoothstep(.014,.036,abs(vBoard.y-.05));
      paint=mix(paint,vec3(.98,.74,.4),.33*seam+.62*trim);
      paint*=.86+.14*cos(6.283*vBoard.x)+.31*vBoard.y;
    }else if(finish==${PLASTER}.){
      // Rain streaks and crumbling plaster reveal courses of fired brick.
      float streak=oNoise(p*vec2(4.2,.39));
      float edge=.47*oNoise(p*.61)+.27*patina+.18*streak+.08*oNoise(p*21.);
      vec2 bricks=p*vec2(3.48,9.1);
      bricks.x+=.5*mod(floor(bricks.y),2.);
      vec2 joint=abs(fract(bricks)-.5);
      vec3 fired=vec3(.31,.125,.067)*(.55+.65*oHash(floor(bricks)));
      fired=mix(fired,vec3(.24,.185,.135),detail*smoothstep(.39,.48,max(joint.x,joint.y)));
      paint*=.54+.42*streak+.28*patina;
      paint=mix(paint,fired,smoothstep(.54,.58,edge));
      paint*=.57+.43*smoothstep(0.,.5,abs(edge-.54)*5.);
    }else if(finish==${DRAIN}.){
      // Cast covers over the two gutters with slots along each edge.
      float u=abs(abs(vLocal.x)-2.41);
      float joint=abs(fract(vLocal.z*1.5)-.5);
      float slot=abs(fract(vLocal.z*12.)-.5);
      paint*=.62+.55*patina+.23*oHash(vec2(floor(vLocal.z*1.5),2.));
      paint*=1.-detail*.78*max(smoothstep(.47,.498,joint),
        (1.-smoothstep(.16,.26,slot))*(1.-smoothstep(.032,.046,abs(u-.067))));
    }else if(finish==29.){
      // Dust builds up along the fronts and in the broken asphalt,
      // leaving a pair of darker ruts down the centre.
      vec2 q=vLocal.xz;
      float grit=oNoise(q*31.);
      float rut=abs(abs(q.x+.13*sin(q.y*.71)+.07*patina)-.84);
      float wear=oNoise(q*vec2(9.,.79));
      float crack=abs(oNoise(q*1.35+grit*.074)-.51);
      // The original slabs show through irregular patches of tar.
      vec2 slab=q*vec2(.73,.57)+.026*(grit-.5);
      slab.y+=.46*mod(floor(slab.x),2.);
      vec2 seam=abs(fract(slab)-.5);
      float tar=smoothstep(.47,.56,.52*oNoise(q*.62)+.24*patina+.17*wear+.07*grit);
      float chips=smoothstep(.475,.5,max(seam.x,seam.y)+.017*grit);
      paint*=.83+.34*oHash(floor(slab))-.42*chips*detail;
      paint=mix(paint,vec3(.196,.166,.136),tar*.84);
      paint*=.76+.43*patina+.46*(grit-.5)+.23*wear;
      paint*=1.-.42*(1.-smoothstep(.12,.46,abs(abs(q.x)-2.41)))*patina;
      paint*=1.-.43*smoothstep(1.85,4.21,abs(q.x));
      // Ambient shade at the wheels persists under the shop awnings,
      // where the sun's shadow map cannot separate the carts from the road.
      float stop=clamp(round((q.y-(${stalls[0]}.))/8.),0.,${stalls.length - 1}.);
      vec2 delta=abs(vec2(abs(q.x)-3.53,q.y-(${stalls[0]}.+8.*stop)));
      float under=length(delta*vec2(1.03,.62));
      float wheel=length((delta-vec2(.54,.77))*vec2(1.55,1.));
      paint*=.44+.56*smoothstep(.25,1.24,under);
      paint*=.35+.65*smoothstep(.05,.32,wheel);
      paint*=1.-.31*(1.-smoothstep(.05,.32,rut))*wear;
      paint*=1.-.44*(1.-smoothstep(.002,.034,crack))*detail*wear;
    }else if(finish==30.){
      float stain=oNoise(p*vec2(3.5,.39));
      float chips=oNoise(p*18.)*.24+stain*.46+.3*patina;
      paint=mix(paint,vec3(.157,.078,.038),.67*smoothstep(.62,.75,chips));
      paint*=.56+.65*stain+.25*patina;
    }else if(finish==31.){
      vec2 label=abs(vBoard-.5);
      float carton=step(.19,vColor.g);
      float emblem=mix(length(label*vec2(.7,1.)),max(label.x*.6,label.y),carton);
      float stripe=1.-smoothstep(.014,.037,abs(label.y-.325));
      float type=step(.48,fract(vBoard.y*24.))*step(label.y,.275)*step(.175,label.y);
      paint*=.68+.44*patina-.32*type*detail;
      paint=mix(paint,vec3(.98,.78,.46),.77*(1.-smoothstep(.14,.185,emblem))+.42*stripe);
      paint*=1.-.4*step(.41,label.y)-.31*(1.-smoothstep(.02,.053,emblem));
      paint*=.65+.35*smoothstep(.0,.19,vBoard.y);
    }else if(finish==32. || finish==33.){
      vec2 q=vLocal.xz;
      float edge=-q.x-(finish==32.?9.:11.);
      float wet=finish==33.?1.:0.;
      float mottling=oNoise(q*.7);
      vec2 slab=q*vec2(1.92,1.37);
      vec2 pixel=fwidth(slab);
      slab.y+=mod(floor(slab.x),2.)*.5;
      vec2 border=abs(fract(slab)-.5);
      float fade=1.-smoothstep(.065,.36,pixel.x+pixel.y);
      float seam=fade*smoothstep(.47-max(pixel.x,pixel.y)*.1,.5,max(border.x,border.y));
      float band=min(abs(edge-.64),abs(edge-5.97));
      float pool=smoothstep(.56,.75,.76*mottling+.24*patina);
      paint*=.68+.4*oHash(floor(slab))+.27*patina;
      paint*=1.-.51*seam-.24*(1.-smoothstep(.105,.13,band));
      paint*=1.-.42*wet*pool-.35*smoothstep(5.92,6.49,edge);
    }else if(finish==34.){
      float slab=vLocal.z*.83;
      float joint=1.-smoothstep(.001,.016+fwidth(slab),abs(fract(slab+.5)-.5));
      paint*=.71+.18*oHash(vec2(floor(slab),1.))+.27*patina-.47*joint;
    }else if(finish==35.){
      float speckle=oNoise(vLocal.xz*13.+vLocal.y*7.);
      float strata=sin(19.*vLocal.y+3.*vLocal.z+patina*6.);
      paint*=(.6+.64*speckle+.11*strata)*(.48+.73*patina);
    }else if(finish==${BALLAST}. || finish==${TRACK}.){
      // Broken stone in two sizes, dark with oil and brake dust between rails.
      vec2 q=vLocal.xz*7.3,r=vec2(q.x*.8-q.y*.6,q.x*.6+q.y*.8)*1.7;
      float close=1.-smoothstep(.15,.8,fwidth(q.x)+fwidth(q.y));
      float chips=.55*oHash(floor(q))+.45*oHash(floor(r)+31.);
      paint*=.62+.4*patina+close*(.75*chips-.36);
      paint=mix(paint,paint*vec3(1.15,.9,.72),smoothstep(.45,.7,oNoise(vLocal.xz*.31)));
      if(finish==${TRACK}.){
        // Metres across the track and sleepers along it. Both are averaged
        // out before they get too fine to draw.
        float off=abs(vBoard.x-.5)*${ACROSS.toFixed(2)};
        float tie=vBoard.y/.68,fall=fwidth(tie),thin=fwidth(off);
        float slab=1.-smoothstep(.17-fall*.5,.2+fall*.5,abs(fract(tie)-.5));
        slab=mix(slab,.37,smoothstep(.3,.8,fall))*(1.-smoothstep(1.29-thin,1.31+thin,off));
        paint*=1.-.3*(1.-smoothstep(.2,.8,off));
        paint=mix(paint,vec3(.27,.25,.22)*(.62+.5*oHash(vec2(floor(tie),3.))+.3*patina),slab*.9);
        float rail=abs(off-${(GAUGE / 2).toFixed(3)});
        paint=mix(paint,vec3(.17,.075,.035),.4*(1.-smoothstep(.05,.22+thin,rail)));
        paint=mix(paint,vec3(.4,.385,.36),min(1.,.072/max(thin,.072))*(1.-smoothstep(.03,.05+thin,rail)));
      }
    }else if(finish==${RUNWAY}.){
      // Metres from the middle, and from the nearer end.
      float u=(vBoard.x-.5)*${(HALF * 2).toFixed(1)},s=vBoard.y;
      float thin=fwidth(u)*.7+.004,far=fwidth(s)*.7+.004;
      float worn=oNoise(vLocal.xz*.9)*.6+oNoise(vLocal.xz*.07)*.4;
      float grit=oHash(floor(vLocal.xz*19.))*(1.-smoothstep(.02,.09,fwidth(vLocal.x)+fwidth(vLocal.z)));
      paint*=.62+.5*worn+.16*grit;
      // Paved in lanes, resealed here and there.
      float lane=abs(fract(u/6.+.5)-.5)*6.;
      paint*=1.-.2*(1.-smoothstep(.03,.1+thin,lane));
      paint*=1.-.22*smoothstep(.62,.66,oNoise(vec2(floor(u/6.+.5)*3.7,s*.021)));
      // Rubber, where the wheels come down.
      float wheels=1.-smoothstep(1.2,3.6,abs(abs(u)-3.4));
      paint*=1.-.5*wheels*smoothstep(50.,110.,s)*(1.-smoothstep(190.,330.,s))*(.55+.6*worn);
      #define STRIPE(d,w,f) (1.-smoothstep(w-f,w+f,d))
      float edge=STRIPE(abs(abs(u)-16.4),.3,thin);
      float centre=STRIPE(abs(u),.24,thin)*STRIPE(abs(mod(s,30.)-9.),9.,far)*step(60.,s);
      float keys=STRIPE(abs(abs(mod(abs(u),3.4)-1.7)),.9,thin)*STRIPE(abs(s-15.),9.,far)*step(abs(u),14.)*step(.6,abs(u));
      float aim=STRIPE(abs(abs(u)-6.4),1.7,thin)*STRIPE(abs(s-165.),14.,far);
      float touch=STRIPE(abs(mod(abs(u)-4.7,2.2)-1.1),.55,thin)*step(4.7,abs(u))*step(abs(u),11.3)*STRIPE(abs(s-96.),9.,far);
      float lines=max(max(edge,centre),max(keys,max(aim,touch)));
      paint=mix(paint,vec3(.66,.645,.6)*(.8+.3*worn),lines*(.72+.28*smoothstep(.2,.55,worn)));
    }else if(finish==9.){
      float rust=oNoise(p*vec2(2.,.45));
      paint*=.73+.29*rust+.18*detail*cos(p.x*47.);
      paint=mix(paint,vec3(.29,.102,.048),smoothstep(.75,.94,rust)*.72);
    }else if(finish==${STONE}.){
      vec2 q=p*vec2(1.5,3.4);
      q.x+=.5*mod(floor(q.y),2.);
      vec2 edge=abs(fract(q)-.5);
      float joint=smoothstep(.43,.49,max(edge.x,edge.y));
      paint*=.85+.25*oHash(floor(q))-.23*joint*detail;
    }else if(finish==${YARD}.){
      ${yardColour}
    }else if(finish==${PAVING}.){
      vec2 q=vLocal.xz*vec2(1.78,3.2);
      q.x+=.5*mod(floor(q.y),2.);
      vec2 edge=abs(fract(q)-.5);
      float near=1.-smoothstep(.09,.4,fwidth(q.x)+fwidth(q.y));
      paint*=.82+.28*oHash(floor(q))+.1*patina-.21*near*smoothstep(.45,.49,max(edge.x,edge.y));
    }else if(finish==${GLASS}.){
      paint*=.68+.62*patina+.23*sin(vLocal.y*2.);
    }else if(finish==${GOLD}.){
      float rib=sin(96.*atan(vLocal.x,vLocal.z));
      paint*=.94+.06*rib*detail;
    }else if(finish==${MOON}.){
      // A painted lunar landscape with broad maria and small bright rims.
      vec2 q=vec2(atan(vLocal.x,vLocal.z)*3.1,(vLocal.y-12.28)*.31);
      float sea=oNoise(q*.9)*.64+oNoise(q*3.)*.36;
      vec2 cell=floor(q*3.);
      vec2 shift=vec2(oHash(cell+9.),oHash(cell+20.))-.5;
      float d=length(fract(q*3.)-.5-shift*.39);
      float rim=.045+.22*oHash(cell);
      paint*=.72+.27*sea+.16*patina-.087*(1.-smoothstep(rim-.06,rim,d))
           +.133*(1.-smoothstep(.01,.08,abs(d-rim)));
    }else if(finish==${CLIFF}.){
      vec2 face=vec2(vLocal.x+vLocal.z*.78,vLocal.y);
      float seam=oNoise(face*vec2(3.4,.26))*.54+oNoise(face*.67)*.46;
      float bed=fract(vLocal.y*.37+.22*seam+.026*vLocal.x);
      paint*=(.48+.94*seam+.31*patina)*(.69+.31*smoothstep(.01,.085,bed));
      paint=mix(paint,paint*vec3(.55,.89,.39),smoothstep(.59,.78,seam));
    }else if(finish==${TILE_ROOF}.){
      float flap=fract(vLocal.y*5.);
      float ridge=cos(32.*dot(vLocal.xz,vec2(vFace.z,-vFace.x)));
      paint*=(.81+.28*patina)*(.87+detail*(.18*ridge+.24*flap));
    }else if(finish==${SCREEN}.){
      vec2 grille=fract(vec2(atan(vLocal.x,vLocal.z)*34.38,vLocal.y*2.9))-.5;
      paint*=.77-.68*(1.-smoothstep(.29,.46,abs(grille.x)+abs(grille.y)));
    }
    ${cricketColour}
    diffuseColor.rgb=paint*(.86+.22*patina)*(.68+.32*smoothstep(0.,2.,vLocal.y));
    glow=finish==${LAMP}.?vColor.rgb*1.7:vec3(0.);
    if(finish==${BEACON}.){
      float pulse=smoothstep(.52,.99,cos(3.96*breeze));
      glow=vColor.rgb*(.85+8.*pulse);
    }else if(finish==${CAB}.){
      float panel=atan(vLocal.x,vLocal.z)*5.73;
      float shade=oHash(vec2(floor(panel),floor(vLocal.y*.42)));
      float lights=smoothstep(.68,.94,fract(.46*vLocal.y))*(.2+.8*shade);
      glow=vec3(.042,.061,.076)+vec3(.91,.716,.394)*lights;
    }`,
  rough: `if(vFinish>1.5&&vFinish<3.5)roughnessFactor=.34;
    if(abs(vFinish-33.)<.5)roughnessFactor=mix(.76,.29,smoothstep(.42,.74,oNoise(vLocal.xz*.7)));
    if(abs(vFinish-35.)<.5)roughnessFactor=.38;
    totalEmissiveRadiance+=glow;`,
};

// A unit box, to place without making a geometry for each: the sites have
// thousands of them, and they are built while the game runs.
const CUBE = new T.BoxGeometry().toNonIndexed().attributes;

/** What is on the stalls in one geometry, in its own frame. */
interface Stocked {
  box: T.Box3;
  wares: Lot<Run>[];
  fixed: Run[];
}

export function workshop(fine: boolean) {
  // One list of loose triangles that grows as it needs to.
  let count = 0,
    room = 4096,
    position = new Float32Array(room * 3),
    normal = new Float32Array(room * 3),
    uv = new Float32Array(room * 2),
    color = new Float32Array(room * 3);
  const tone = new T.Color();
  function reserve(more: number) {
    if (count + more <= room) return;
    while (count + more > room) room *= 2;
    const grown = (from: Float32Array, size: number) => {
      const to = new Float32Array(room * size);
      to.set(from);
      return to;
    };
    position = grown(position, 3);
    normal = grown(normal, 3);
    uv = grown(uv, 2);
    color = grown(color, 3);
  }
  const stock = stocktake<Run>(),
    stalls: Stocked[] = [];
  let open: T.Box3 | null = null; // round the stall being drawn
  const corner = new T.Vector3();
  const queue: (() => void)[] = [];
  const later = (draw: () => void) => void queue.push(draw);
  const stall = (draw: () => void) =>
    later(() => {
      open = new T.Box3();
      draw();
      const all = stock.take();
      if (all.wares.length) stalls.push({ box: open, ...all });
      open = null;
    });
  /** Keeps what was drawn since `from` as one piece of the open stall. */
  function note(from: number, round = false) {
    if (!open) return;
    for (let i = from; i < count; i++)
      open.expandByPoint(corner.fromArray(position, i * 3));
    stock.note({ start: from, count: count - from, round });
  }
  // Boards occupy finishes 10–25, 40–43 and 48–59. Pack U, also of the
  // tracks and runways, into
  // the fractional part of the finish to keep the shared vertex format.
  const packed = (finish: number) =>
    (finish >= 10 && finish < 26) ||
    finish === 28 ||
    finish === 31 ||
    (finish >= 40 && finish < 44) ||
    (finish >= 48 && finish < 60) ||
    finish === TRACK ||
    finish === RUNWAY;
  function paint(from: number, finish: number, u: (i: number) => number) {
    const pack = packed(finish);
    for (let i = from; i < count; i++) {
      tone.toArray(color, i * 3);
      uv[i * 2] = pack ? finish + u(i - from) * 0.5 : finish;
    }
  }
  function put(
    { index, attributes: a, type }: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    colour: number,
    finish = 0,
  ) {
    const n = index ? index.count : a.position.count,
      from = count,
      at = (i: number) => (index ? index.getX(i) : i);
    reserve(n);
    for (let i = 0; i < n; i++, count++) {
      const k = at(i);
      position[count * 3] = a.position.getX(k) + x;
      position[count * 3 + 1] = a.position.getY(k) + y;
      position[count * 3 + 2] = a.position.getZ(k) + z;
      const nx = a.normal.getX(k),
        ny = a.normal.getY(k),
        nz = a.normal.getZ(k),
        long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      normal[count * 3] = nx / long;
      normal[count * 3 + 1] = ny / long;
      normal[count * 3 + 2] = nz / long;
      uv[count * 2 + 1] = a.uv.getY(k);
    }
    tone.set(colour);
    paint(from, finish, (i) => a.uv.getX(at(i)));
    note(from, /^(Sphere|Icosahedron)/.test(type));
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: number,
    finish = 0,
    angle = 0,
  ) {
    const from = count,
      { array: p } = CUBE.position,
      { array: n } = CUBE.normal,
      { array: t } = CUBE.uv,
      c = Math.cos(angle),
      s = Math.sin(angle);
    reserve(CUBE.position.count);
    for (let i = 0; i < CUBE.position.count; i++, count++) {
      const k = i * 3,
        to = count * 3,
        u = p[k] * w,
        v = p[k + 2] * d;
      position[to] = c * u + s * v + x;
      position[to + 1] = p[k + 1] * h + y;
      position[to + 2] = c * v - s * u + z;
      normal[to] = c * n[k] + s * n[k + 2];
      normal[to + 1] = n[k + 1];
      normal[to + 2] = c * n[k + 2] - s * n[k];
      uv[count * 2 + 1] = t[i * 2 + 1];
    }
    tone.set(colour);
    paint(from, finish, (i) => t[i * 2]);
    note(from);
  }
  // Rings are specified bottom first, optionally tapering to another radius.
  const ring = (
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    colour: number,
    top = r,
    finish = 0,
    n = fine ? 48 : 24,
    angle = 0,
  ) =>
    put(
      new T.CylinderGeometry(top, r, h, n).rotateY(angle),
      x,
      y + h / 2,
      z,
      colour,
      finish,
    );
  const panel = (
    x: number,
    y: number,
    z: number,
    points: number[][],
    colour: number,
  ) =>
    put(
      new T.ShapeGeometry(
        new T.Shape(points.map(([u, v]) => new T.Vector2(u, v))),
      ),
      x,
      y,
      z,
      colour,
    );
  const orbit = (
    n: number,
    fn: (s: number, c: number, a: number, k: number) => void,
  ) => {
    for (let k = 0; k < n; k++) {
      const a = (k * tau) / n;
      fn(Math.sin(a), Math.cos(a), a, k);
    }
  };
  return {
    fine,
    put,
    box,
    ring,
    panel,
    orbit,
    later,
    stall,
    ware: stock.ware,
    stalls,
    /** All that was put off, and then the geometry of everything. */
    *geometry(): Steps<T.BufferGeometry> {
      for (const draw of queue) {
        yield;
        draw();
      }
      const g = new T.BufferGeometry();
      for (const [name, list, size] of [
        ["position", position, 3],
        ["normal", normal, 3],
        ["uv", uv, 2],
        ["color", color, 3],
      ] as const) {
        yield;
        g.setAttribute(
          name,
          new T.BufferAttribute(list.slice(0, count * size), size),
        );
      }
      return g;
    },
  };
}

function pagoda({ ring, box, orbit, fine, later }: Workshop) {
  // Each bell grows from concentric terraces, with smaller rings at the hti.
  const bell = (x: number, z: number, scale: number) => {
    const band = (
      y: number,
      r: number,
      h: number,
      top: number,
      colour = gilt,
    ) => ring(x, y * scale, z, r * scale, h * scale, colour, top * scale, GOLD);
    ring(x, -4, z, 22.6 * scale, 4 + scale, 0xa45425);
    band(1, 22.8, 0.6, 22.8);
    band(1.6, 21.8, 4, 21.8, 0xd98222);
    band(5.6, 22.4, 1, 21.2);
    band(6.6, 21, 3.6, 17.6);
    band(10.2, 18.3, 0.8, 18.2);
    band(11, 18, 3, 14.3);
    band(14, 14.7, 1, 14.5);
    band(15, 14.5, 4, 10.1);
    band(19, 10.1, 5, 7.8);
    band(24, 7.8, 3, 7.2);
    band(27, 7.7, 1.3, 7.4);
    for (let j = 0; j < 8; j++)
      band(
        28.3 + j * 1.33,
        7.3 - j * 0.66,
        1.33,
        6.15 - j * 0.66,
        j % 2 ? 0xf2a425 : 0xfbc457,
      );
    band(38.94, 2.32, 4, 1.2);
    band(42.94, 1.72, 2.2, 0.53);
    band(45.14, 0.55, 5.2, 0);
    if (!fine || scale < 1) return;
    const bay = (s: number, c: number, a: number, k: number) => {
      box(
        21.8 * s,
        3.42,
        21.8 * c,
        2.8,
        3.7,
        0.3,
        k % 3 ? 0x944824 : 0x542619,
        0,
        a,
      );
      box(
        22 * Math.sin(a + 0.0873),
        3.3,
        22 * Math.cos(a + 0.0873),
        0.38,
        4,
        0.42,
        0xffd576,
        0,
        a + 0.0873,
      );
      ring(21 * s, 6.18, 21 * c, 0.57, 1.6, 0xfabd3e, 0.04, GOLD, 8);
    };
    orbit(36, (...at) => later(() => bay(...at)));
    for (let i = 0; i < 4; i++)
      band(43 + i * 0.58, 1.94 - i * 0.35, 0.17, 1.94 - i * 0.35, 0xffdd76);
  };
  later(() => bell(0, 0, 1));
  // Stepped portico with a recessed teak door and brass finials.
  box(0, 1.2, 22.3, 7.6, 7.9, 2.8, 0x973719);
  box(0, 2, 23.74, 4.5, 5.8, 0.14, 0x4a1e13);
  for (const side of [-1, 1]) {
    ring(side * 3, -1, 23.86, 0.39, 6.3, 0xe0b252, 0.31, GOLD, 12);
    ring(side * 3, 5.3, 23.86, 0.61, 0.36, 0xffce65, 0.61, GOLD, 12);
  }
  for (let i = 0; i < 3; i++) {
    box(
      0,
      5.58 + i * 0.84,
      22.49,
      9.6 - i * 2,
      0.37,
      4.47 - i * 0.5,
      gilt,
      GOLD,
    );
    box(0, 5.94 + i * 0.84, 22.49, 8 - i * 2, 0.48, 3.84 - i * 0.5, 0xbc551c);
  }
  ring(0, 7.55, 22.8, 0.81, 2.4, gilt, 0, GOLD, 12);
  for (const s of [-1, 1]) bell(s * 26.5, 12, 0.19);
}

function planetarium({ ring, put, box, fine }: Workshop) {
  ring(0, -3, 0, 13.3, 3.48, basalt);
  ring(0, 0.48, 0, 12.6, 3.2, blue, 12.6, GLASS);
  // Deep radial fins flare out at the base of the window band.
  const shell = 0xe3ded1;
  ring(0, 3.68, 0, 12.63, 0.42, shell, 12.55);
  ring(0, 4.1, 0, 12.26, 1.61, 0x203746, 12.03, GLASS);
  ring(0, 5.71, 0, 12.55, 0.45, shell, 12.5);
  ring(0, 6.16, 0, 12.18, 5.59, shell, 11.3);
  ring(0, 11.75, 0, 11.56, 0.57, shell, 11.49);
  for (const side of [-1, 1]) {
    const x = side * 14.2;
    ring(x, -0.44, 0, 4.7, 4.06, shell, 4.34);
    ring(x, 3.62, 0, 4.27, 1.09, blue, 4.18, GLASS);
    ring(x, 4.71, 0, 4.26, 0.69, shell, 4.19);
    put(
      new T.SphereGeometry(3.31, 24, 10, 0, tau, 0, Math.PI / 2),
      x,
      5.4,
      0,
      0x8f989c,
      GLASS,
    );
    if (fine)
      for (let k = 0; k < 6; k++)
        put(
          new T.TorusGeometry(3.325, 0.043, 4, 22, Math.PI).rotateY(
            (k * Math.PI) / 6,
          ),
          x,
          5.4,
          0,
          slate,
        );
  }
  for (let k = 0; k < 24; k++) {
    const a = ((k + 0.5) * tau) / 24;
    const rib = (
      bottom: number,
      top: number,
      r: number,
      end: number,
      depth: number,
    ) => {
      const dr = end - r,
        h = top - bottom;
      put(
        new T.BoxGeometry(0.352, Math.hypot(dr, h), depth)
          .rotateX(Math.atan2(dr, h))
          .rotateY(a),
        (Math.sin(a) * (end + r)) / 2,
        (top + bottom) / 2,
        (Math.cos(a) * (end + r)) / 2,
        shell,
      );
    };
    if (k > 0 && k < 23) rib(-0.29, 5.84, 14.1, 12.47, 0.99);
    rib(5.77, 12.78, 12.48, 11.47, 0.96);
  }
  put(
    new T.SphereGeometry(
      10.8,
      fine ? 48 : 24,
      fine ? 24 : 12,
      0,
      tau,
      0,
      Math.PI / 2,
    ).scale(1, 0.83, 1),
    0,
    12.28,
    0,
    0xe7e2d7,
    MOON,
  );
  box(0, 3.27, 13.4, 10, 0.3, 4.6, limestone);
  box(0, 1.67, 13, 8.6, 3.35, 3.8, 0x243236, GLASS);
  if (!fine) return;
  for (let i = -4; i <= 4; i++) box(i, 1.68, 14.94, 0.082, 3.3, 0.1, limestone);
  for (let k = 0; k < 24; k++) {
    const a = (k * tau) / 24;
    ring(
      12.7 * Math.sin(a),
      0.33,
      12.7 * Math.cos(a),
      0.19,
      3.4,
      limestone,
      0.19,
      0,
      8,
    );
  }
}

function tower(w: Workshop) {
  const { ring, box, orbit, put, fine } = w;
  const { bar } = props(w);
  // A twisting, tapered shaft. Rotate each horizontal section a little
  // further and vary the radius to flare into the glazed lookout.
  ring(0, -3, 0, 14, 3.45, slate);
  ring(0, 0.45, 0, 13.4, 4.64, blue, 13.4, GLASS);
  ring(0, 5.09, 0, 14, 0.5, limestone);
  const shaft = new T.CylinderGeometry(1, 1, 42, 3, 32, true);
  const p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / 42 + 0.5;
    const a = Math.atan2(p.getX(i), p.getZ(i)) + t * 1.42;
    const r = 5.35 + 4.4 * (1 - t) ** 3 + 4.9 * t ** 6;
    p.setXYZ(i, Math.sin(a) * r, p.getY(i), Math.cos(a) * r);
  }
  // Split the three corners so each twisted face shades smoothly upwards.
  const skin = shaft.toNonIndexed();
  const v = skin.attributes.position,
    n = skin.attributes.normal;
  for (let i = 0; i < v.count; i++) {
    const t = v.getY(i) / 42 + 0.5;
    const start = i - (i % 3);
    const mid = Math.atan2(
      v.getX(start) + v.getX(start + 1) + v.getX(start + 2),
      v.getZ(start) + v.getZ(start + 1) + v.getZ(start + 2),
    );
    const a =
      ((Math.floor(((mid - t * 1.42) * 3) / tau) + 0.5) * tau) / 3 + t * 1.42;
    const slope = (-13.2 * (1 - t) ** 2 + 29.4 * t ** 5) / 84;
    n.setXYZ(i, Math.sin(a), -slope, Math.cos(a));
  }
  put(skin, 0, 26.45, 0, 0xe6ded0);
  ring(0, 45.6, 0, 7.5, 3.6, limestone, 10.2, 0, 12);
  ring(0, 49.2, 0, 10.2, 4.7, 0x193847, 11.14, CAB, 12);
  for (const y of [49.2, 50.35, 53.88])
    ring(
      0,
      y,
      0,
      10.5 + (y - 49.2) * 0.21,
      0.29,
      slate,
      10.5 + (y - 49.2) * 0.21,
      0,
      12,
    );
  ring(0, 54.17, 0, 11.45, 0.48, limestone, 11.45, 0, 12);
  ring(0, 54.65, 0, 6.8, 1.2, slate);
  // Two stacked glass cabs, with a band of sky between the eaves.
  ring(0, 55.85, 0, 6.95, 4.68, 0x132933, 8.32, CAB, 24);
  ring(0, 60.53, 0, 8.56, 0.97, 0x939795, 8.73, 0, 24);
  ring(0, 61.5, 0, 8.73, 0.18, slate, 8.73, 0, 24);
  ring(0, 61.68, 0, 0.12, 3.2, slate, 0.06, 0, 6);
  orbit(8, (s, c) => {
    for (const [r, y] of [
      [8.5, 61.68],
      [11.1, 54.65],
    ]) {
      ring(r * s, y, r * c, 0.084, 0.51, slate, 0.084, 0, 6);
      ring(r * s, y + 0.51, r * c, 0.214, 0.36, 0xff1911, 0.175, BEACON, 7);
    }
  });
  for (const side of [-1, 1])
    bar([9.35 * side, 0.3, -6.41], [side * 3.69, 45.95, 6.11], 1.91, 0xbfb8ab);
  // Scalloped roof and branching supports behind the tower.
  for (let j = 0; j < 4; j++) {
    const x = -30 + j * 8;
    box(x, 4.19, 9, 8, 10, 10, 0x244250, CAB);
    box(x, 8.93, 9.1, 8, 0.48, 10.6, limestone);
    for (let k = 0; k < 10; k++) {
      const t = (k * Math.PI) / 10;
      const y = 9.32 + 1.75 * Math.sin(t);
      const next = 9.32 + 1.75 * Math.sin(t + Math.PI / 10);
      put(
        new T.BoxGeometry(Math.hypot(0.8, next - y) + 0.07, 0.35, 13.7).rotateZ(
          Math.atan2(next - y, 0.8),
        ),
        x - 3.6 + k * 0.8,
        (y + next) / 2,
        8,
        limestone,
      );
      box(
        x - 3.6 + k * 0.8,
        (y + 9.1) / 2,
        4.14,
        0.81,
        y - 9.1,
        0.32,
        0x2a3846,
        CAB,
      );
    }
    if (!fine) continue;
    for (let k = -3; k <= 3; k++) {
      box(x + k, 4.54, 3.93, 0.07, 9, 0.14, slate);
      if (!k) bar([x, 0.1, 3], [x, 6.4, 3], 0.39, limestone);
      bar(
        [x + k * 0.05, 6.4, 3],
        [x + k * 1.19, 9.27, 2.5],
        0.109,
        0xffd69a,
        LAMP,
      );
    }
    for (let h = 1; h < 9; h += 1.65) box(x, h, 3.87, 8, 0.088, 0.119, slate);
  }
  if (fine)
    orbit(24, (s, c, a, k) => {
      box(13.4 * s, 2.7, 13.4 * c, 0.16, 4.8, 0.14, slate, 0, a);
      bar(
        [s * 6.94, 55.84, c * 6.94],
        [s * 8.33, 60.55, c * 8.33],
        0.133,
        slate,
      );
      const r = k % 2 ? 10.27 : 10.67;
      put(
        new T.BoxGeometry(0.15, 4.72, 0.19).rotateX(0.195).rotateY(a),
        s * r,
        51.6,
        c * r,
        slate,
      );
    });
}

function basilica({ box, ring, panel, put, orbit, fine }: Workshop) {
  const cross = (x: number, y: number, z: number) => {
    box(x, y, z, 0.135, 1.97, 0.135, limestone);
    box(x, y + 0.34, z, 1.01, 0.14, 0.135, limestone);
  };
  // Layer pointed lancets and their alternating stone surrounds.
  function lancet(x: number, y: number, z: number, w: number, h: number) {
    const pane = (
      width: number,
      height: number,
      offset: number,
      colour: number,
    ) => {
      const r = width / 2;
      panel(
        x,
        y,
        z + offset,
        [
          [-r, 0],
          [r, 0],
          [r, height - r * 1.35],
          [0.78 * r, height - r * 0.72],
          [0, height],
          [-0.78 * r, height - r * 0.72],
          [-r, height - r * 1.35],
        ],
        colour,
      );
    };
    pane(w + 0.43, h + 0.27, 0, limestone);
    pane(w, h, 0.024, 0x352e2c);
    if (!fine) return;
    pane(w * 0.78, h - 0.2, 0.046, blue);
    // Jewel-coloured lozenges on either side of the central mullion.
    for (let k = 0; k < 5; k++)
      for (const side of [-1, 1]) {
        const r = 0.128 * w;
        const paneY = y + 0.145 * h + k * 0.114 * h;
        panel(
          x + side * w * 0.19,
          paneY,
          z + 0.063,
          [
            [0, -r],
            [r, 0],
            [0, r],
            [-r, 0],
          ],
          [0x973b33, 0x49849a, 0xe0a54b, 0x454e86][(k + side + 1) % 4],
        );
      }
    for (const side of [-1, 1]) {
      box(
        x + side * w * 0.54,
        y + h * 0.28,
        z + 0.085,
        0.16,
        h * 0.58,
        0.2,
        limestone,
      );
      for (let i = 0; i < 4; i++)
        box(
          x + side * w * 0.54,
          y + 0.5 + i * 0.69,
          z + 0.192,
          0.23,
          0.22,
          0.016,
          basalt,
        );
    }
    box(x, y + h * 0.45, z + 0.073, 0.11, h * 0.88, 0.085, limestone);
    box(x, y + 0.05, z + 0.074, w + 0.6, 0.17, 0.31, limestone);
    box(x, y + h * 0.58, z + 0.074, w, 0.11, 0.1, basalt);
  }
  box(0, 5.15, 0, 16, 15.8, 32, basalt, STONE);
  for (const side of [-1, 1]) {
    put(
      new T.BoxGeometry(9.84, 0.35, 32.5).rotateZ(-side * 0.54),
      side * 4.1,
      15.44,
      0,
      0x90432d,
    );
    for (let z = -14; z <= 8; z += 4) {
      box(side * 8.03, 6, z, 0.64, 14, 0.57, limestone, STONE);
      box(side * 8.05, 7.42, z + 1.92, 0.18, 7.82, 2.42, blue, GLASS);
      if (fine) box(side * 8.17, 7.42, z + 1.92, 0.15, 7.85, 0.12, limestone);
    }
  }
  for (const z of [-16.02, 16.02])
    panel(
      0,
      12.8,
      z,
      [
        [-8.3, 0],
        [8.3, 0],
        [0, 5.26],
      ],
      basalt,
    );
  box(0, 7.4, 16.19, 14.9, 18.5, 1, basalt, STONE);
  panel(
    0,
    16.4,
    16.7,
    [
      [-7, 0],
      [7, 0],
      [0, 5.75],
    ],
    basalt,
  );
  for (const side of [-1, 1]) {
    const x = side * 8.13;
    box(x, 9.45, 13.6, 5.65, 23, 7.28, basalt, STONE);
    for (const y of [0.48, 6.57, 12.48, 19.74, 21.05])
      box(x, y, 13.6, 6.01, 0.39, 7.65, limestone);
    for (const y of [1, 7.18, 13.24])
      lancet(x, y, 17.29, 2.6, y > 12 ? 5.7 : 4.9);
    for (const sign of [-1, 1]) {
      const edge = x + sign * 2.54;
      box(edge, 10.24, 17.31, 0.49, 21.5, 0.58, limestone, STONE);
      ring(edge, 21.1, 17.31, 0.48, 3.6, limestone, 0.03, 0, 8);
      if (fine)
        for (let i = 0; i < 19; i++)
          box(edge, 1.42 + i, 17.61, 0.74, 0.26, 0.17, 0xb4a389);
    }
    ring(x, 21.05, 13.6, 3.01, 9.95, limestone, 0.08, 0, 8);
    cross(x, 31.75, 13.6);
    put(
      new T.BoxGeometry(8, 0.35, 0.48).rotateZ(-side * 0.68),
      side * 3.04,
      19.54,
      16.9,
      limestone,
    );
    lancet(side * 3.45, 0.5, 16.77, 1.7, 4.7);
    lancet(side * 3.25, 7.65, 16.77, 2.01, 5.69);
  }
  lancet(0, 0.05, 16.77, 3.9, 6.7);
  for (const side of [-1, 1]) {
    box(side * 0.94, 1.79, 16.93, 1.82, 4.67, 0.18, 0x5f3521);
    for (let k = 0; k < 4; k++)
      box(side * (0.23 + 0.46 * k), 1.83, 17.04, 0.365, 4.55, 0.07, 0x844e2b);
    for (const y of [0.52, 2.36, 4.03])
      box(side * 0.94, y, 17.1, 1.84, 0.16, 0.08, 0x492e22);
  }
  lancet(0, 7.65, 16.77, 2.23, 5.69);
  box(0, 6.98, 16.77, 10.8, 0.32, 0.67, limestone);
  box(0, 14.02, 16.77, 10.8, 0.34, 0.61, limestone);
  // Rose window and tracery under the central gable.
  put(new T.CircleGeometry(1.68, 32), 0, 16.76, 16.86, blue);
  put(new T.TorusGeometry(1.65, 0.18, 6, 32), 0, 16.76, 16.91, limestone);
  orbit(8, (s, c) =>
    put(
      new T.TorusGeometry(0.4, 0.085, 5, 12),
      s * 1.03,
      16.76 + c * 1.03,
      16.93,
      limestone,
    ),
  );
  cross(0, 22.78, 16.82);
}

// White marble complex on its own sea wall. The path rises gently to meet
// the mainland, with its crossing clear between the two rows of posts.
function hajiAli(w: Workshop) {
  const { box, ring, panel, put, orbit, fine } = w;
  const marble = 0xf3f0e6,
    shade = 0xc3c5b9,
    teal = 0x185d51;
  const { start, end, width, rise } = CAUSEWAY;
  box(0, -2, 0, 40, 4, 36, 0x8d8270, STONE);
  box(0, -0.13, 0, 40.1, 0.26, 36.1, limestone, PAVING);
  const angle = Math.atan2(rise, end - start);
  const slope = (
    x: number,
    y: number,
    w: number,
    h: number,
    d: number,
    colour: number,
    finish = 0,
  ) =>
    put(
      new T.BoxGeometry(w, h, d).rotateX(-angle),
      x,
      y + rise / 2,
      (start + end) / 2,
      colour,
      finish,
    );
  const len = Math.hypot(end - start, rise);
  slope(0, -2.15, width, 4, len + 0.14, 0x8b8175);
  slope(0, -0.105, width, 0.21, len, 0xb7a388, PAVING);
  seaWalls(w);
  for (const side of [-1, 1]) {
    box(side * 19.81, 0.31, 0, 0.42, 0.62, 36, marble, STONE);
    box(side * 11.45, 0.31, 17.79, 17.1, 0.62, 0.42, marble, STONE);
  }
  box(0, 0.31, -17.79, 40, 0.62, 0.42, marble, STONE);
  // A curved bulb with a projecting shoulder, drum and brass finial.
  function dome(x: number, y: number, z: number, r: number) {
    const profile = [
      [0.86, 0],
      [0.86, 0.15],
      [0.96, 0.32],
      [1, 0.54],
      [0.94, 0.83],
      [0.79, 1.04],
      [0.51, 1.21],
      [0.21, 1.35],
      [0.065, 1.47],
      [0, 1.52],
    ];
    const lathe = new T.LatheGeometry(
      profile.map(([u, v]) => new T.Vector2(u * r, v * r)),
      fine ? 32 : 16,
    );
    put(lathe, x, y, z, marble);
    ring(x, y, z, r * 0.94, 0.1 * r, shade);
    ring(x, y + 1.39 * r, z, 0.113 * r, 0.15 * r, gilt, 0.113 * r, GOLD, 12);
    ring(x, y + 1.53 * r, z, 0.065 * r, 0.34 * r, gilt, 0, GOLD, 12);
  }
  box(0, 3.68, -1, 18, 7.36, 15, marble, STONE);
  for (const y of [0.31, 6.72, 7.43]) box(0, y, -1, 18.6, 0.28, 15.6, marble);
  ring(0, 7.48, -1, 5.43, 1.28, shade);
  dome(0, 8.68, -1, 5.5);
  for (const side of [-1, 1])
    for (const z of [-8, 6]) {
      const x = 8.48 * side;
      ring(x, 0, z, 0.91, 8.52, marble, 0.77, 0, 8);
      ring(x, 8.52, z, 1.04, 0.28, shade);
      dome(x, 8.8, z, 0.92);
    }
  // Stepped arch surrounds, a carved screen and a recessed central entrance.
  const arch = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    colour: number,
  ) => {
    const edge = [
      [0, 0],
      [1, 0],
      [1, 0.6],
      [0.94, 0.7],
      [0.81, 0.74],
      [0.78, 0.81],
      [0.6, 0.84],
      [0.53, 0.91],
      [0.3, 0.94],
      [0, 1],
    ];
    panel(
      x,
      y,
      z,
      [
        ...edge,
        ...edge
          .slice(1, -1)
          .reverse()
          .map(([u, v]) => [-u, v]),
      ].map(([u, v]) => [u * w, v * h]),
      colour,
    );
  };
  for (let j = -2; j <= 2; j++) {
    const x = j * 3.22,
      y = j ? 1.23 : 0.04,
      h = j ? 4.49 : 6.1;
    arch(x, y, 6.53, 1.46, h, shade);
    arch(x, y, 6.56, 1.27, h - 0.15, j ? teal : 0x30281f);
    if (fine && j)
      for (let k = -3; k <= 3; k++)
        box(x + k * 0.31, 2.84, 6.59, 0.061, 3.13, 0.062, limestone);
    if (fine)
      for (const s of [-1, 1])
        ring(x + s * 1.51, 0, 6.57, 0.127, 6.63, marble, 0.116, 0, 8);
  }
  if (fine)
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const z = -5.98 + i * 3.28;
        box(s * 9.02, 3.5, z, 0.11, 4.1, 1.95, teal);
        for (let j = -2; j <= 2; j++)
          box(s * 9.09, 3.5, z + j * 0.36, 0.1, 4.12, 0.078, marble);
        box(s * 9.15, 5.64, z, 0.45, 0.19, 2.51, marble);
      }
  // The minaret has three projecting balconies and an open lantern.
  const x = 13,
    z = -3;
  ring(x, 0, z, 1.96, 21, marble, 1.13, STONE, 12);
  for (const y of [6, 12, 18, 21]) {
    const r = 2.56 - y * 0.032;
    ring(x, y - 0.65, z, r * 0.69, 0.65, shade, r);
    ring(x, y, z, r, 0.23, marble);
    ring(x, y + 0.23, z, r - 0.08, 0.53, limestone, r - 0.08, SCREEN);
  }
  ring(x, 21, z, 0.92, 2.85, teal);
  orbit(8, (s, c) =>
    ring(x + s * 1.19, 21, z + c * 1.19, 0.125, 2.98, marble, 0.125, 0, 6),
  );
  ring(x, 23.9, z, 1.64, 0.24, marble);
  dome(x, 24.1, z, 1.53);
}

function gilbert({ box, ring, put, orbit, fine, later }: Workshop) {
  // Weathered basalt columns ring the central plug. Vary the width and
  // height of the joints so the cliff reads differently from each side.
  const rock = [0x5a5147, 0x63574b, 0x776556, 0x544e47, 0x635b52];
  const noise = (k: number) =>
    0.5 + 0.5 * Math.sin(312.46 * k + Math.sin(k * 21.8) * 15);
  ring(0, -4, 0, 17.6, 33, rock[1], 14.85, CLIFF, 22);
  const column = (s: number, c: number, a: number, k: number) => {
    const r = 15.34 + 1.14 * noise(k),
      w = (fine ? 1.4 : 2.38) + 0.72 * noise(k + 21);
    const top = 26.3 + 3.12 * noise(k + 8);
    ring(r * s, -4, r * c, w, top + 4, rock[k % 5], w * 0.71, CLIFF, 6, a);
    if (fine) {
      const h = 1.2 + noise(k + 61) * 7;
      if (c < 0 || s > 0.18)
        ring(
          (r + 1.16) * s,
          -3,
          (r + 1.16) * c,
          w * 0.85,
          h + 3,
          rock[(k + 3) % 5],
          w * 0.43,
          CLIFF,
          5,
          a,
        );
    }
  };
  orbit(fine ? 66 : 33, (...at) => later(() => column(...at)));
  ring(0, 28.85, 0, 15.25, 0.76, 0x675d43, 15.6, CLIFF);
  ring(0, 29.6, 0, 15.66, 0.27, 0x994834, 15.66, PAVING);
  ring(0, 29.85, 0, 14.25, 0.03, 0xd6b28b, 14.25, PAVING);
  if (fine) {
    // Inlaid red and cream stone around the open court.
    ring(0, 29.88, -4, 3.5, 0.012, 0xa54832);
    ring(0, 29.89, -4, 3.28, 0.012, limestone, 3.28, PAVING);
    orbit(12, (s, c, a) =>
      box(1.82 * s, 29.91, -4 + 1.82 * c, 0.61, 0.02, 1.64, 0xb95335, 0, a),
    );
    ring(0, 29.9, -4, 0.99, 0.025, 0x91432c, 0.99, 0, 12);
    ring(0, 29.91, -4, 0.74, 0.02, limestone, 0.74, 0, 12);
  }
  orbit(40, (s, c, a) => {
    if (a > STAIRS.end - 0.07 && a < STAIRS.end + STAIRS.landing + 0.07) return;
    box(s * 14.98, 30.34, c * 14.98, 0.11, 1.11, 0.11, slate);
    box(s * 14.99, 30.88, c * 14.99, 2.39, 0.09, 0.09, slate, 0, a);
  });
  // Stair treads cantilever out of the rock. Each one overlaps the next
  // slightly on the outside of the bend. The top deck reaches the garden.
  const { start, end, foot, top, inner, outer, landing } = STAIRS;
  const n = fine ? 156 : 52,
    step = (end - start) / n;
  for (let j = 0; j < n; j++) {
    const a = start + (j + 0.5) * step,
      y = foot + ((top - foot) * (j + 0.5)) / n;
    const r = (outer + 14.6) / 2;
    box(
      r * Math.sin(a),
      y - 0.37,
      r * Math.cos(a),
      step * outer + 0.045,
      0.74,
      outer - 14.6,
      j % 8 === 0 ? 0xbbae98 : 0x998f7d,
      PAVING,
      a,
    );
    if (fine && j % 4 === 0) {
      for (const radial of [inner, outer - 0.11]) {
        box(
          radial * Math.sin(a),
          y + 0.45,
          radial * Math.cos(a),
          0.09,
          1.14,
          0.09,
          slate,
          0,
          a,
        );
      }
    }
  }
  for (let k = 0; k < 39; k++) {
    const a = start + ((k + 0.5) * (end - start)) / 39;
    const y = foot + ((top - foot) * (k + 0.5)) / 39;
    for (const radial of [inner, outer - 0.11]) {
      const run = (radial * (end - start)) / 39,
        rise = (top - foot) / 39;
      put(
        new T.BoxGeometry(Math.hypot(run, rise) + 0.045, 0.11, 0.11)
          .rotateZ(Math.atan2(rise, run))
          .rotateY(a),
        Math.sin(a) * radial,
        y + 1,
        Math.cos(a) * radial,
        0xc9baa1,
      );
    }
  }
  const mid = end + landing / 2;
  box(
    18 * Math.sin(mid),
    top - 0.4,
    18 * Math.cos(mid),
    4.67,
    0.8,
    8.65,
    limestone,
    0,
    mid,
  );
  box(
    18 * Math.sin(end + landing),
    top + 0.44,
    18 * Math.cos(end + landing),
    0.21,
    0.89,
    8.65,
    slate,
    0,
    end + landing,
  );
  box(
    22 * Math.sin(mid),
    top + 0.44,
    22 * Math.cos(mid),
    4.62,
    0.89,
    0.18,
    slate,
    0,
    mid,
  );
  function shrine(x: number, z: number, size: number, paint: number) {
    const y = 29.86;
    box(x, y + 1.74 * size, z, 6 * size, 3.52 * size, 5.61 * size, paint);
    box(
      x,
      y + 1.4 * size,
      z + 2.82 * size,
      1.66 * size,
      2.8 * size,
      0.13,
      0x463324,
    );
    box(x, y + 3.5 * size, z, 6.95 * size, 0.42, 6.26 * size, 0xcd5831);
    // Plinth, plaster pilasters, recessed shutters and a garland above the doors.
    if (fine) {
      const trim = 0x9e3925,
        ivory = 0xffeac2;
      const block = (
        u: number,
        v: number,
        w: number,
        l: number,
        h: number,
        d: number,
        col: number,
        finish = 0,
      ) =>
        box(
          x + size * u,
          y + size * v,
          z + size * w,
          l * size,
          h * size,
          d * size,
          col,
          finish,
        );
      block(0, 0.24, 0, 6.26, 0.48, 5.85, 0x956959, STONE);
      block(0, 0.52, 0, 6.32, 0.12, 5.89, trim);
      block(0, 3.15, 0, 6.27, 0.16, 5.85, ivory);
      for (const side of [-1, 1]) {
        for (const end of [-1, 1]) {
          block(side * 2.84, 1.81, end * 2.64, 0.55, 2.56, 0.55, ivory);
          block(side * 2.84, 2.86, end * 2.64, 0.66, 0.23, 0.66, trim);
          block(side * 2.84, 0.78, end * 2.64, 0.62, 0.29, 0.62, trim);
        }
        for (const row of [-1, 1]) {
          block(side * 3.02, 1.82, row * 1.11, 0.12, 1.48, 1.18, trim);
          block(side * 3.09, 1.82, row * 1.11, 0.09, 1.26, 0.96, 0x352c2b);
          for (let j = -2; j <= 2; j++)
            block(
              side * 3.15,
              1.82,
              row * 1.11 + j * 0.17,
              0.07,
              1.29,
              0.054,
              ivory,
            );
          block(side * 3.15, 2.61, row * 1.11, 0.48, 0.13, 1.48, ivory);
          block(row * 1.22, 1.83, side * 2.81, 0.23, 2.64, 0.21, trim);
        }
        block(side * 0.63, 1.52, -2.83, 0.72, 1.61, 0.13, 0x723b27);
        block(side * 0.63, 1.52, -2.91, 0.56, 1.44, 0.08, 0x392c27);
        for (let j = -2; j <= 2; j++)
          block(side * 0.63, 1.52 + j * 0.26, -2.98, 0.56, 0.06, 0.07, ivory);
        block(side * 0.87, 1.43, 2.88, 0.22, 2.87, 0.26, ivory);
        block(side * 0.33, 1.47, 2.92, 0.55, 2.61, 0.12, 0x773b22);
        for (let j = 0; j < 3; j++)
          block(
            side * 0.33,
            0.58 + j * 0.83,
            2.995,
            0.43,
            0.63,
            0.06,
            0x4d2a20,
          );
        block(side * 0.12, 1.44, 3.07, 0.06, 0.37, 0.08, gilt);
      }
      block(0, 0.3, 2.89, 1.55, 0.6, 0.16, 0x4d2a20);
      block(0, 2.87, 2.95, 2.18, 0.21, 0.51, trim);
      for (let j = -10; j <= 10; j++) {
        const h = 2.57 + 0.28 * (j / 10) ** 2;
        ring(
          x + j * 0.096 * size,
          y + h * size,
          z + 3.12 * size,
          0.068 * size,
          0.14 * size,
          j % 3 ? 0xffb617 : 0xe44b15,
          0.061 * size,
          0,
          6,
        );
      }
    }
    for (let i = 0; i < 6; i++) {
      const r = (2.54 - i * 0.33) * size;
      ring(
        x,
        y + (3.68 + i * 0.78) * size,
        z,
        r,
        0.82 * size,
        paint,
        r * 0.74,
        0,
        8,
      );
      ring(
        x,
        y + (3.68 + i * 0.78) * size,
        z,
        r * 1.02,
        0.17,
        0xc95c22,
        r * 1.02,
        0,
        8,
      );
    }
    ring(x, y + 8.3 * size, z, 0.7 * size, 1.46 * size, gilt, 0, GOLD, 10);
    ring(x, y + 9 * size, z, 0.047, 3.1, slate);
    put(
      new T.ShapeGeometry(
        new T.Shape([
          new T.Vector2(0, 0),
          new T.Vector2(3.31, 0.41),
          new T.Vector2(0, 1.15),
        ]),
      ),
      x,
      y + 10.91 * size,
      z,
      0xff6217,
    );
  }
  later(() => shrine(-4.4, 4, 1, 0xf6b957));
  later(() => shrine(4, 6, 0.72, 0xf2d6ab));
  const planter = ({ x, z }: (typeof summitPlanters)[number], k: number) => {
    ring(x, 29.85, z, 1, 0.44, 0xaf5942, 1.12, STONE, 12);
    ring(x, 30.28, z, 1.19, 0.12, limestone, 1.19, 0, 12);
    ring(x, 30.39, z, 0.95, 0.03, 0x4d3521, 0.95, 0, 12);
    if (fine)
      orbit(5, (dx, dz, b, j) => {
        put(
          new T.IcosahedronGeometry(1, 1).scale(1.2, 0.98, 1.18),
          x + 1.17 * dx,
          32.35 + noise(k * 7 + j),
          z + 1.17 * dz,
          j % 2 ? 0x607939 : 0x52632d,
        );
      });
    ring(x, 29.7, z, 0.22, 3.15, basalt, 0.15, 0, 6);
    put(
      new T.IcosahedronGeometry(1, 1).scale(2.1, 1.32, 2.14),
      x,
      32.54 + noise(k),
      z,
      k % 2 ? 0x52672b : 0x697b36,
    );
  };
  summitPlanters.forEach((at, k) => later(() => planter(at, k)));
}

const builders = {
  ...districtBuilders,
  ...airportBuilders,
  ...aircraftBuilders,
  csmt: terminus,
  powai,
  bandraStation(w: Workshop) {
    bandraStation(w);
    for (const part of [stationClock, bookingArch, bandraPlatforms])
      w.later(() => part(w));
  },
  kanheri,
  pagoda,
  planetarium,
  basilica,
  tower,
  hajiAli,
  gilbert,
};
// Apply the identical vertex displacement to the sun's depth pass.
const fabricDepth = new T.MeshDepthMaterial({
  depthPacking: T.RGBADepthPacking,
});
fabricDepth.customProgramCacheKey = () => "district-fabric";
fabricDepth.onBeforeCompile = (shader) => {
  shader.uniforms.breeze = windTime;
  shader.vertexShader =
    monumentShader.pars +
    "\n" +
    patchShader(shader.vertexShader, [
      "#include <begin_vertex>",
      "#include <begin_vertex>\n" + monumentShader.vertex,
    ]);
};

const _pose = new T.Matrix4();

export function createMonuments(
  material: T.MeshStandardMaterial,
  /** Gets the stalls among them as they are drawn. */
  shelves = new Set<Shelf>(),
) {
  const geometries = new Map<string, T.BufferGeometry>(),
    stocked = new Map<string, Stocked[]>();
  function open(key: string, mesh: T.Mesh, tile: Tile) {
    const { x, y, z } = mesh.position;
    _pose
      .makeRotationY(mesh.rotation.y)
      .setPosition(x + tile.ox, y, z + tile.oz);
    for (const { box, wares, fixed } of stocked.get(key) ?? [])
      shelves.add({
        sphere: box.getBoundingSphere(new T.Sphere()).applyMatrix4(_pose),
        wares: wares.map(({ marks, ...about }) => ({
          ...about,
          pieces: marks.map((run) => ({ mesh, run })),
        })),
        fixed: fixed.map((run) => ({ mesh, run })),
      });
  }
  /** Linear features are split at tile boundaries and cached with the sites. */
  function* stretch(
    tile: Tile,
    fine: boolean,
    name: string,
    draw: typeof airfield,
  ): Steps<T.Mesh | null> {
    const key = name + " " + tile.tx + " " + tile.tz + " " + fine;
    if (!geometries.has(key)) {
      const tools = workshop(fine);
      if (!draw(tools, tile)) return null;
      geometries.set(key, yield* tools.geometry());
    }
    const mesh = new T.Mesh(geometries.get(key), material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = fine;
    return mesh;
  }
  /** In steps, see steps.ts. */
  function* build(tile: Tile, fine: boolean): Steps<T.Mesh[]> {
    const meshes: T.Mesh[] = [];
    for (const s of tile.landmarks ?? []) {
      if (s.wetland) continue;
      const key = (s.cricket ?? s.id) + fine;
      if (!geometries.has(key)) {
        const tools = workshop(fine);
        if (s.cricket) buildCricket(tools, s.cricket);
        else builders[s.id as keyof typeof builders](tools);
        const geometry = yield* tools.geometry();
        geometries.set(key, geometry);
        if (fine) stocked.set(key, tools.stalls);
      }
      const mesh = new T.Mesh(geometries.get(key), material);
      mesh.position.set(s.x - tile.ox, s.y, s.z - tile.oz);
      mesh.rotation.y = s.yaw;
      open(key, mesh, tile);
      mesh.name = s.name;
      mesh.receiveShadow = true;
      mesh.castShadow = fine;
      if (
        fine &&
        (s.id === "dharavi" || s.id === "juhu" || s.id === "borivali")
      )
        mesh.customDepthMaterial = fabricDepth;
      meshes.push(mesh);
    }
    if (fine)
      for (const s of courts) {
        const x = s.x - tile.ox,
          z = s.z - tile.oz;
        if (x < -100 || x > TILE + 100 || z < -100 || z > TILE + 100) continue;
        const key = s.id + " court " + tile.tx + " " + tile.tz;
        if (!geometries.has(key)) {
          const tools = workshop(true);
          if (!forecourt(tools, tile, s.id)) continue;
          const geometry = yield* tools.geometry();
          geometries.set(key, geometry);
          stocked.set(key, tools.stalls);
        }
        const mesh = new T.Mesh(geometries.get(key), material);
        mesh.name = key;
        mesh.position.set(x, 0, z);
        mesh.rotation.y = s.yaw;
        open(key, mesh, tile);
        mesh.castShadow = mesh.receiveShadow = true;
        if (s.id === "basilica" || s.id === "bandraStation")
          mesh.customDepthMaterial = fabricDepth;
        meshes.push(mesh);
      }
    const field = yield* stretch(tile, fine, "Mumbai airfield", airfield);
    if (field) meshes.push(field);
    const line = yield* stretch(tile, fine, "Western line", railway);
    if (line) meshes.push(line);
    return meshes;
  }
  return withSamples(build, () => {
    const tools = workshop(true);
    tools.box(0, 0, 0, 1, 1, 1, limestone);
    const mesh = new T.Mesh(finish(tools.geometry()), material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = fabricDepth;
    return [mesh];
  });
}
