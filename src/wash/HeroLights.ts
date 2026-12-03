import * as THREE from 'three';

/**
 * Lights that frame the subject from wherever the camera stands: a pink-red rim from behind and a cool
 * blue edge from one side (so the silhouette never melts into the dark bay), and a soft light on her face.
 * Always in the scene (intensity 0 when off) so the shaders never recompile.
 */
export class HeroLights {
  private rim = new THREE.SpotLight(0xff3a78, 0, 14, 0.55, 0.8, 1.4);
  private edge = new THREE.SpotLight(0x5ab4ff, 0, 14, 0.55, 0.8, 1.4);
  private face = new THREE.SpotLight(0xfff1ea, 0, 6, 0.35, 0.9, 1.6);
  private level = 0;

  constructor(scene: THREE.Scene) {
    for (const l of [this.rim, this.edge, this.face]) scene.add(l, l.target);
  }

  /**
   * @param cam camera position
   * @param target the subject's centre
   * @param height the subject's height
   * @param head her head (robot), or null (car)
   * @param on 0..1 (fades in and out)
   */
  update(dt: number, cam: THREE.Vector3, target: THREE.Vector3, height: number, head: THREE.Vector3 | null, on: number) {
    this.level += (on - this.level) * Math.min(1, dt * 3);
    const d = new THREE.Vector3(cam.x - target.x, 0, cam.z - target.z);
    if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
    d.normalize();
    const side = new THREE.Vector3(-d.z, 0, d.x);
    const R = Math.max(2.5, height * 1.1), big = height > 2.5;
    // behind her, high, aimed at her upper body
    this.rim.position.copy(target).addScaledVector(d, -R).add(new THREE.Vector3(0, height * 0.95, 0)).addScaledVector(side, R * 0.35);
    this.rim.target.position.copy(target).add(new THREE.Vector3(0, height * 0.15, 0));
    this.edge.position.copy(target).addScaledVector(side, -R).addScaledVector(d, -R * 0.45).add(new THREE.Vector3(0, height * 0.55, 0));
    this.edge.target.position.copy(target);
    this.rim.intensity = (big ? 34 : 9) * this.level;
    this.edge.intensity = (big ? 18 : 5) * this.level;
    if (head) {
      // between the player and her face, a little above
      const toCam = cam.clone().sub(head).normalize();
      this.face.position.copy(head).addScaledVector(toCam, 1.4).add(new THREE.Vector3(0, 0.5, 0));
      this.face.target.position.copy(head);
      this.face.intensity = 5 * this.level;
    } else this.face.intensity = 0;
  }
}
