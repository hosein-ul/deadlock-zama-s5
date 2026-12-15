import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const GritShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uDamage: { value: 0 },
    uChromatic: { value: 0.0012 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uDamage;
    uniform float uChromatic;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 offset = vec2(uChromatic, 0.0);
      float r = texture2D(tDiffuse, vUv + offset).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - offset).b;
      vec3 col = vec3(r, g, b);

      // Subtle gritty film grain
      float grain = (rand(vUv * vec2(800.0, 450.0) + fract(uTime)) - 0.5) * 0.045;
      col += grain;

      // Subtle dark vignette framing the table
      float dist = distance(vUv, vec2(0.5));
      float vig = smoothstep(0.84, 0.28, dist);
      col *= mix(0.56, 1.0, vig);

      // Blood-red damage flash around edges
      if (uDamage > 0.01) {
        float edge = smoothstep(0.25, 0.78, dist);
        col = mix(col, vec3(0.75, 0.06, 0.05), edge * uDamage * 0.75);
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostFXPipeline {
  public composer: EffectComposer;
  public gritPass: ShaderPass;
  private damageFlash = 0;
  private chromaKick = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.18, // crisp restrained glow
      0.45,
      0.92
    );
    this.composer.addPass(bloom);

    this.gritPass = new ShaderPass(GritShader);
    this.composer.addPass(this.gritPass);
  }

  public triggerBlastFX(playerHit: boolean): void {
    this.chromaKick = 0.014;
    if (playerHit) {
      this.damageFlash = 1.0;
    }
  }

  public resize(w: number, h: number): void {
    this.composer.setSize(w, h);
  }

  public render(t: number, dt: number): void {
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.45);
    this.chromaKick = THREE.MathUtils.lerp(this.chromaKick, 0.0012, Math.min(1, dt * 8));
    this.gritPass.uniforms.uTime.value = t;
    this.gritPass.uniforms.uDamage.value = this.damageFlash;
    this.gritPass.uniforms.uChromatic.value = this.chromaKick;
    this.composer.render();
  }
}
