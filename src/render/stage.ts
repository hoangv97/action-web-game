import {
  AmbientLight,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { PALETTE } from './palette';

/** The scene, camera and lights. Throws if the browser cannot do WebGL. */
export class Stage {
  readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(40, 1, 0.1, 50);
  private readonly renderer: WebGLRenderer;

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    container.append(this.renderer.domElement);

    this.scene.background = new Color(PALETTE.dark);
    this.camera.position.set(0, 1.5, 4.6);
    this.camera.lookAt(0, 0.9, 0);

    const sun = new DirectionalLight(0xffffff, 2.6);
    sun.position.set(2, 5, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    this.scene.add(sun, new AmbientLight(0xffffff, 1.1));

    const floor = new Mesh(
      new CylinderGeometry(2.4, 2.6, 0.2, 10),
      new MeshStandardMaterial({ color: PALETTE.mid, flatShading: true }),
    );
    floor.position.y = -0.16;
    floor.receiveShadow = true;
    this.scene.add(floor);

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
  }

  run(): void {
    this.renderer.setAnimationLoop(() => this.renderer.render(this.scene, this.camera));
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.container;
    if (!clientWidth || !clientHeight) return;
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(clientWidth, clientHeight);
  }
}
