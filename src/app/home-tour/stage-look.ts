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
