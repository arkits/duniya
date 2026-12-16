import type { Frame } from "../world/sites.ts";

const f = (n: number) => n.toFixed(7);

/**
 * GLSL to change between the map and a hand-built place's own axes: toSite()
 * and toMap() for positions, siteDir() and mapDir() for directions.
 */
export const siteGLSL = ({ x, z, cos, sin }: Frame) => `
vec3 siteDir(vec3 d){return vec3(d.x*${f(cos)}-d.z*${f(sin)},d.y,d.x*${f(sin)}+d.z*${f(cos)});}
vec3 mapDir(vec3 d){return vec3(d.x*${f(cos)}+d.z*${f(sin)},d.y,d.z*${f(cos)}-d.x*${f(sin)});}
vec3 toSite(vec3 p){return siteDir(p-vec3(${f(x)},0.,${f(z)}));}
vec3 toMap(vec3 p){return mapDir(p)+vec3(${f(x)},0.,${f(z)});}
`;
