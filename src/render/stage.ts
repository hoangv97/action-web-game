import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Quality } from '../core/game';
import { PALETTE } from './palette';

export interface View {
  scene: Scene;
  camera: PerspectiveCamera;
}

export function newView(background: number = PALETTE.dark): View {
  const scene = new Scene();
  scene.background = new Color(background);
  return { scene, camera: new PerspectiveCamera(40, 1, 0.1, 120) };
}

/** Views are designed for this shape. Narrower windows zoom out to fit. */
const DESIGN_ASPECT = 16 / 9;

/** The 3D canvas. Shows one view at a time. Throws if the browser cannot do WebGL. */
export class Stage {
  private readonly renderer: WebGLRenderer;
  private view: View | null = null;
  private onPicture: (seconds: number) => void = () => {};

  constructor(
    private readonly container: HTMLElement,
    quality: Quality,
  ) {
    this.renderer = new WebGLRenderer({ antialias: quality !== 'low', powerPreference: 'high-performance' });
    this.setQuality(quality);
    container.append(this.renderer.domElement);
    new ResizeObserver(() => this.resize()).observe(container);
    let last = performance.now();
    this.renderer.setAnimationLoop((now: number) => {
      const seconds = Math.max(0, now - last) / 1000;
      last = now;
      this.onPicture(seconds);
      if (this.view) this.renderer.render(this.view.scene, this.view.camera);
    });
  }

  show(view: View, onPicture: (seconds: number) => void): void {
    this.view = view;
    this.onPicture = onPicture;
    this.resize();
  }

  setQuality(quality: Quality): void {
    const limit = { high: 2, medium: 1.25, low: 0.75 }[quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, limit));
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.resize();
  }

  /** Cost of the last picture, for the performance readout. */
  get cost(): { calls: number; triangles: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles };
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.renderer.setSize(width, height);
    if (!this.view) return;
    const { camera } = this.view;
    camera.aspect = width / height;
    camera.zoom = Math.min(1, camera.aspect / DESIGN_ASPECT);
    camera.updateProjectionMatrix();
  }
}
