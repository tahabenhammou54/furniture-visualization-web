import * as THREE from 'three';

// The look that the 3D Home Tour and the Floor Plan Maker's 3D view have in common: the light of the model
// seen from above, the shadow sizes for each picture quality, and how a device's first quality is chosen.
// Kept in one place so that the two views cannot drift apart.

/** The model seen from above: background, sun and sky light, and where the sun stands, by time of day. */
export const SKY: Record<'day' | 'golden', { bg: string; sun: number; sunI: number; hemiI: number; hemi: number; dir: [number, number, number] }> = {
  day: { bg: '#efede6', sun: 0xfff1e0, sunI: 2.0, hemiI: 1.0, hemi: 0xfffaf2, dir: [0.35, 1.0, 0.25] },
  golden: { bg: '#f2e8d9', sun: 0xffc994, sunI: 2.3, hemiI: 0.8, hemi: 0xfff1e2, dir: [0.95, 0.38, 0.3] },
};

/** Shadow map size for each quality level. */
export const SHADOW_MAP = [4096, 2048, 1024] as const;

/** A phone: a finger is the main pointer and the screen is small. */
export const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  && Math.min(window.screen?.width ?? 9999, window.screen?.height ?? 9999) < 820;

/** A computer that draws without a real graphics card, or with an older built-in one. */
export function weakGraphics(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    return /swiftshader|llvmpipe|software|basic render/i.test(name) || (/intel/i.test(name) && !/arc|iris\(r\) xe|iris xe/i.test(name));
  } catch {
    return false;
  }
}

/**
 * Soft shadow edges without grain. three.js scatters its five looks at the shadow map differently for every pixel
 * of the screen: the edge of a shadow is then a cloud of dots that stays with the screen, and creeps over floor and
 * furniture as soon as the camera moves. Nine looks in a fixed, evenly weighted square give a smooth edge that lies
 * still. Has to run before the first material is built, so it does when this file is loaded.
 */
function steadyShadows(chunk: Record<string, string>): void {
  const code = chunk['shadowmap_pars_fragment'];
  const start = code.indexOf('float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;'), end = code.indexOf(') * 0.2;', start);
  if (start < 0 || end < 0) return; // another version of three.js: its own shadows then
  const looks = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((n) => [Math.round(n / 3), n - Math.round(n / 3) * 3]).map(([i, j]) => `${(2 - Math.abs(i)) * (2 - Math.abs(j))}.0 * texture( shadowMap, vec3( shadowCoord.xy + vec2( ${i}.0, ${j}.0 ) * radius * 0.5, shadowCoord.z ) )`);
  chunk['shadowmap_pars_fragment'] = `${code.slice(0, start)}shadow = ( ${looks.join(' + ')} ) * 0.0625;${code.slice(end + ') * 0.2;'.length)}`;
}

/**
 * Pictures of surfaces are looked up a little softer than the chip would by itself, relief and gloss more than
 * colour: at full sharpness single threads and grains light up and go out again while the camera moves.
 */
function steadySurfaces(chunk: Record<string, string>): void {
  const soften = (name: string, look: string, by: number) => { chunk[name] = chunk[name].split(`${look} )`).join(`${look}, ${by.toFixed(2)} )`); };
  soften('map_fragment', 'texture2D( map, vMapUv', 0.3);
  soften('normal_fragment_maps', 'texture2D( normalMap, vNormalMapUv', 1);
  soften('roughnessmap_fragment', 'texture2D( roughnessMap, vRoughnessMapUv', 1);
}

/**
 * The light of windows, calculated in a shorter way. How they light a surface is exactly three.js's own sum over the
 * edges of the window; how they mirror in it is no longer worked out a second time through tables, but by following
 * the reflected look to the window and seeing how squarely it hits, softer the rougher the surface is. It looks the
 * same and takes a good quarter off the time a walked frame needs, more than any other single thing did.
 */
function quickWindows(chunk: Record<string, string>): void {
  const name = 'lights_physical_pars_fragment', code = chunk[name];
  const start = code.indexOf('void RE_Direct_RectArea_Physical('), end = code.indexOf('#endif\n\nvoid RE_Direct_Physical', start);
  if (start < 0 || end < 0) return; // another version of three.js: its own light then
  chunk[name] = `${code.slice(0, start)}
	float windowMirrored( const in RectAreaLight light, const in vec3 toLight, const in vec3 facing, const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
		vec3 look = reflect( - viewDir, normal );
		float along = dot( look, facing );
		float far = dot( toLight, facing ) / max( along, 0.001 );
		if ( along <= 0.0 ) return 0.0;
		vec3 hit = look * far - toLight;
		vec2 size = vec2( length( light.halfWidth ), length( light.halfHeight ) );
		vec2 off = abs( vec2( dot( hit, light.halfWidth ), dot( hit, light.halfHeight ) ) ) / size;
		float blur = far * roughness * roughness * 1.2 + 0.01;
		vec2 share = smoothstep( - blur, blur, size - off ) * min( vec2( 1.0 ), size / blur );
		return share.x * share.y;
	}
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 toLight = rectAreaLight.position - geometryPosition;
		vec3 facing = cross( rectAreaLight.halfWidth, rectAreaLight.halfHeight );
		if ( dot( facing, toLight ) <= 0.0 ) return; // behind the window
		facing = normalize( facing );
		vec3 a = normalize( toLight + rectAreaLight.halfWidth - rectAreaLight.halfHeight );
		vec3 b = normalize( toLight - rectAreaLight.halfWidth - rectAreaLight.halfHeight );
		vec3 c = normalize( toLight - rectAreaLight.halfWidth + rectAreaLight.halfHeight );
		vec3 d = normalize( toLight + rectAreaLight.halfWidth + rectAreaLight.halfHeight );
		vec3 sum = LTC_EdgeVectorFormFactor( b, a ) + LTC_EdgeVectorFormFactor( c, b ) + LTC_EdgeVectorFormFactor( d, c ) + LTC_EdgeVectorFormFactor( a, d );
		float l = length( sum );
		reflectedLight.directDiffuse += rectAreaLight.color * material.diffuseContribution * max( ( l * l + dot( sum, geometryNormal ) ) / ( l + 1.0 ), 0.0 );
		float rim = pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 5.0 ) * ( 1.0 - 0.7 * material.roughness );
		reflectedLight.directSpecular += rectAreaLight.color * mix( material.specularColorBlended, vec3( 1.0 ), rim ) * windowMirrored( rectAreaLight, toLight, facing, geometryNormal, geometryViewDir, material.roughness );
		#ifdef USE_CLEARCOAT
			float rimCoat = pow( 1.0 - saturate( dot( geometryClearcoatNormal, geometryViewDir ) ), 5.0 );
			clearcoatSpecularDirect += rectAreaLight.color * mix( material.clearcoatF0, vec3( material.clearcoatF90 ), rimCoat ) * windowMirrored( rectAreaLight, toLight, facing, geometryClearcoatNormal, geometryViewDir, material.clearcoatRoughness );
		#endif
	}
${code.slice(end)}`;
}

quickWindows(THREE.ShaderChunk as unknown as Record<string, string>);
steadyShadows(THREE.ShaderChunk as unknown as Record<string, string>);
steadySurfaces(THREE.ShaderChunk as unknown as Record<string, string>);
