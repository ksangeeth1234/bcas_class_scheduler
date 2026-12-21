import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Compass, Layers, Maximize2, RotateCcw } from 'lucide-react';
import { Classroom } from '../types';

export type HallVisualStatus = 'Available' | 'Partial' | 'Occupied' | 'Maintenance' | 'Virtual';

export interface Campus3DHallItem {
  classroom: Classroom;
  status: HallVisualStatus;
  utilizationPct: number; // 0..100 (seats used OR booked ratio)
  badgeText: string; // e.g., "40 free" or "4/4 days"
  subtitleText: string; // e.g., "Occupied · Dr. Perera" or "Available"
  matchesFilter: boolean;
}

interface Campus3DViewProps {
  items: Campus3DHallItem[];
  selectedFacilityId: string | null;
  onSelectFacility: (facilityId: string) => void;
  modeLabel: string; // e.g., "Today · 09:15 AM – 10:15 AM" or "January 2027 · Weekdays"
}

type CameraPreset = 'iso' | 'top' | 'front';

const STATUS_HEX: Record<HallVisualStatus, number> = {
  Available: 0x059669,
  Partial: 0xd97706,
  Occupied: 0xdc2626,
  Maintenance: 0x64748b,
  Virtual: 0x0284c7,
};

const ZONE_SHORT_LABEL: Record<string, string> = {
  'West Wing Lecture Halls': 'WEST WING HALLS',
  'East Wing Lecture Halls': 'EAST WING HALLS',
  'Technology & Computing Labs': 'COMPUTING LABS',
  'Civil / Engineering Labs': 'ENGINEERING LABS',
  'Specialized Practical Labs & Kitchen': 'PRACTICAL LABS',
  'Digital & Distance Learning Halls': 'DIGITAL HALLS',
  'Auditorium & Institutional Facilities': 'AUDITORIUM & MAIN',
};

const _camTargetGoal = new THREE.Vector3();
const _camPosGoal = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();

function shortenHallLabel(classroom: Classroom): string {
  const cleaned = classroom.name
    .replace(/\([^)]*\)/g, '')
    .replace(/\bLecture Hall\b/gi, 'Hall')
    .replace(/\bComputer Lab\b/gi, 'Lab')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 16 ? `${cleaned.slice(0, 15)}…` : cleaned;
}

function createHallRoofTexture(
  facilityId: string,
  title: string,
  seats: number,
  badge: string,
  accentHex: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const colorStr = `#${accentHex.toString(16).padStart(6, '0')}`;
    ctx.fillStyle = colorStr;
    ctx.fillRect(0, 0, canvas.width, 52);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(facilityId, 24, 27);

    ctx.textAlign = 'right';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${seats} seats`, canvas.width - 24, 27);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 38px system-ui, -apple-system, sans-serif';
    ctx.fillText(title, 24, 146);

    ctx.fillStyle = colorStr;
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(badge, 24, 232);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createZoneSignTexture(label: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#112238';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, canvas.height - 10, canvas.width, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 - 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createCampusFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e7edf4';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#d3dce8';
    ctx.lineWidth = 2;
    const step = 64;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    ctx.strokeStyle = '#c5d1e0';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.22)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.08)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface HallNodeRefs {
  group: THREE.Group;
  hitBox: THREE.Mesh;
  crownMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  bodyMat: THREE.MeshStandardMaterial;
  usageBar: THREE.Mesh;
  usageBarMat: THREE.MeshStandardMaterial;
  selectRing: THREE.Mesh;
  labelMesh: THREE.Mesh;
  labelMat: THREE.MeshBasicMaterial;
  barMaxW: number;
  basePos: THREE.Vector3;
  height: number;
}

export function Campus3DView({
  items,
  selectedFacilityId,
  onSelectFacility,
  modeLabel,
}: Campus3DViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('iso');

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const selectedRef = useRef(selectedFacilityId);
  selectedRef.current = selectedFacilityId;
  const onSelectRef = useRef(onSelectFacility);
  onSelectRef.current = onSelectFacility;

  const sceneApiRef = useRef<{
    syncItems: (nextItems: Campus3DHallItem[], selId: string | null) => void;
    flyToPreset: (p: CameraPreset) => void;
    focusFacility: (id: string) => void;
  } | null>(null);

  const physicalItems = useMemo(
    () => items.filter((i) => !i.classroom.isVirtual),
    [items]
  );

  const hoveredItem = useMemo(
    () => physicalItems.find((i) => i.classroom.facilityId === hoveredId) ?? null,
    [physicalItems, hoveredId]
  );

  // Sync item statuses/selection into the existing 3D scene without rebuilding WebGL
  useEffect(() => {
    sceneApiRef.current?.syncItems(physicalItems, selectedFacilityId);
  }, [physicalItems, selectedFacilityId]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement)) {
        setDockOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef3f8');
    scene.fog = new THREE.Fog('#eef3f8', 62, 130);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.5, 220);
    camera.position.set(28, 25, 36);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minDistance = 12;
    controls.maxDistance = 85;
    controls.target.set(0, 0.8, 0);

    // Warm/cool studio architectural lighting rig (1 shadow caster)
    const hemi = new THREE.HemisphereLight(0xd9ecff, 0x9aa8b8, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.0);
    keyLight.position.set(28, 42, 26);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 110;
    keyLight.shadow.camera.left = -36;
    keyLight.shadow.camera.right = 36;
    keyLight.shadow.camera.top = 36;
    keyLight.shadow.camera.bottom = -36;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x90cbff, 0.55);
    rimLight.position.set(-30, 18, -28);
    scene.add(rimLight);

    // Track disposable textures/geoms/materials
    const disposables: Array<{ dispose: () => void }> = [envTarget];
    const hallNodes = new Map<string, HallNodeRefs>();
    const pickables: THREE.Mesh[] = [];

    // Ground plane with procedural architectural grid
    const floorTex = createCampusFloorTexture(maxAnisotropy);
    disposables.push(floorTex);
    const groundGeo = new THREE.PlaneGeometry(170, 130);
    const groundMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);
    disposables.push(groundGeo, groundMat);

    // Campus soft contact shadow under master podium
    const shadowTex = createRadialShadowTexture();
    disposables.push(shadowTex);
    const contactGeo = new THREE.PlaneGeometry(76, 56);
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const contactPlane = new THREE.Mesh(contactGeo, contactMat);
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.0;
    scene.add(contactPlane);
    disposables.push(contactGeo, contactMat);

    // Group physical rooms by category into clean architectural wings
    const grouped = new Map<string, Campus3DHallItem[]>();
    for (const item of itemsRef.current) {
      if (item.classroom.isVirtual) continue;
      const list = grouped.get(item.classroom.category) ?? [];
      list.push(item);
      grouped.set(item.classroom.category, list);
    }

    const categories = Array.from(grouped.keys());
    const zoneSpacingX = 18;
    const zoneCols = Math.min(3, Math.max(1, categories.length));
    const zoneRows = Math.ceil(categories.length / zoneCols);

    const mullionGeo = new THREE.BoxGeometry(0.14, 1, 0.14);
    const mullionMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.82,
      roughness: 0.28,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      roughness: 0.88,
      metalness: 0.04,
    });
    const zoneSlabMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.9,
      metalness: 0.02,
    });
    const zoneTrimMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      roughness: 0.45,
      metalness: 0.3,
    });
    disposables.push(mullionGeo, mullionMat, plinthMat, zoneSlabMat, zoneTrimMat);

    categories.forEach((cat, zIdx) => {
      const rooms = grouped.get(cat) ?? [];
      const col = zIdx % zoneCols;
      const row = Math.floor(zIdx / zoneCols);

      const zoneColsInner = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(rooms.length * 1.4))));
      const zoneRowsInner = Math.ceil(rooms.length / zoneColsInner);
      const cellW = 3.9;
      const cellD = 3.5;
      const slabW = zoneColsInner * cellW + 2.0;
      const slabD = zoneRowsInner * cellD + 2.6;

      const zx = (col - (zoneCols - 1) / 2) * zoneSpacingX;
      const zz = (row - (zoneRows - 1) / 2) * 14.5;

      const zoneGroup = new THREE.Group();
      zoneGroup.position.set(zx, 0, zz);
      scene.add(zoneGroup);

      // Raised architectural wing podium
      const slabGeo = new THREE.BoxGeometry(slabW, 0.24, slabD);
      const slab = new THREE.Mesh(slabGeo, zoneSlabMat);
      slab.position.y = 0.12;
      slab.receiveShadow = true;
      slab.castShadow = !isSoftwareGl;
      zoneGroup.add(slab);
      disposables.push(slabGeo);

      const trimGeo = new THREE.BoxGeometry(slabW + 0.16, 0.06, slabD + 0.16);
      const trim = new THREE.Mesh(trimGeo, zoneTrimMat);
      trim.position.y = 0.04;
      zoneGroup.add(trim);
      disposables.push(trimGeo);

      // Crisp zone label plate at front edge of wing
      const zoneLabel = ZONE_SHORT_LABEL[cat] ?? cat.toUpperCase();
      const signTex = createZoneSignTexture(zoneLabel, maxAnisotropy);
      const signGeo = new THREE.PlaneGeometry(Math.min(slabW - 0.8, 7.6), 1.05);
      const signMat = new THREE.MeshBasicMaterial({
        map: signTex,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.rotation.x = -Math.PI / 2;
      sign.position.set(0, 0.255, slabD / 2 - 0.7);
      zoneGroup.add(sign);
      disposables.push(signTex, signGeo, signMat);

      // Build each composite multi-part lecture hall model
      rooms.forEach((item, rIdx) => {
        const room = item.classroom;
        const rCol = rIdx % zoneColsInner;
        const rRow = Math.floor(rIdx / zoneColsInner);
        const rx = (rCol - (zoneColsInner - 1) / 2) * cellW;
        const rz = (rRow - (zoneRowsInner - 1) / 2) * cellD - 0.45;

        const capRatio = THREE.MathUtils.clamp((room.capacity - 15) / 105, 0, 1);
        const bw = 2.6 + capRatio * 0.75;
        const bd = 2.0 + capRatio * 0.55;
        const bh = 1.15 + capRatio * 2.15;

        const statusColor = STATUS_HEX[item.status] ?? 0x059669;

        const hallGroup = new THREE.Group();
        hallGroup.position.set(rx, 0.24, rz);
        zoneGroup.add(hallGroup);

        // 1. Stone foundation plinth seated flush on wing slab
        const baseGeo = new THREE.BoxGeometry(bw + 0.34, 0.16, bd + 0.34);
        const baseMesh = new THREE.Mesh(baseGeo, plinthMat);
        baseMesh.position.y = 0.08;
        baseMesh.receiveShadow = true;
        baseMesh.castShadow = !isSoftwareGl;
        hallGroup.add(baseMesh);
        disposables.push(baseGeo);

        // 2. Main architectural room body
        const bodyGeo = new THREE.BoxGeometry(bw, bh, bd);
        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          roughness: 0.78,
          metalness: 0.04,
        });
        const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
        bodyMesh.position.y = 0.16 + bh / 2;
        bodyMesh.castShadow = !isSoftwareGl;
        bodyMesh.receiveShadow = true;
        hallGroup.add(bodyMesh);
        disposables.push(bodyGeo, bodyMat);

        // 3. Glazed window band around mid-height (roughness contrast >= 0.6 vs wall)
        const glassGeo = new THREE.BoxGeometry(bw + 0.06, Math.max(0.32, bh * 0.28), bd + 0.06);
        const glassMat = new THREE.MeshPhysicalMaterial({
          color: statusColor,
          roughness: 0.14,
          metalness: 0.18,
          clearcoat: 0.85,
          clearcoatRoughness: 0.12,
          transparent: true,
          opacity: 0.82,
        });
        const glassMesh = new THREE.Mesh(glassGeo, glassMat);
        glassMesh.position.y = 0.16 + bh * 0.56;
        hallGroup.add(glassMesh);
        disposables.push(glassGeo, glassMat);

        // 4. Corner metallic structural mullions
        const cornerOffsets: Array<[number, number]> = [
          [bw / 2 + 0.02, bd / 2 + 0.02],
          [-bw / 2 - 0.02, bd / 2 + 0.02],
          [bw / 2 + 0.02, -bd / 2 - 0.02],
          [-bw / 2 - 0.02, -bd / 2 - 0.02],
        ];
        cornerOffsets.forEach(([ox, oz]) => {
          const mul = new THREE.Mesh(mullionGeo, mullionMat);
          mul.scale.y = bh;
          mul.position.set(ox, 0.16 + bh / 2, oz);
          hallGroup.add(mul);
        });

        // 5. Roof parapet & colored availability crown cap
        const crownGeo = new THREE.BoxGeometry(bw + 0.24, 0.22, bd + 0.24);
        const crownMat = new THREE.MeshStandardMaterial({
          color: statusColor,
          roughness: 0.36,
          metalness: 0.22,
          emissive: new THREE.Color(statusColor),
          emissiveIntensity: 0.08,
        });
        const crownMesh = new THREE.Mesh(crownGeo, crownMat);
        crownMesh.position.y = 0.16 + bh + 0.11;
        crownMesh.castShadow = !isSoftwareGl;
        crownMesh.receiveShadow = true;
        hallGroup.add(crownMesh);
        disposables.push(crownGeo, crownMat);

        // 6. Crisp procedural roof label sign
        const labelTex = createHallRoofTexture(
          room.facilityId,
          shortenHallLabel(room),
          room.capacity,
          item.badgeText,
          statusColor,
          maxAnisotropy
        );
        const labelGeo = new THREE.PlaneGeometry(bw + 0.04, bd + 0.04);
        const labelMat = new THREE.MeshBasicMaterial({
          map: labelTex,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const labelMesh = new THREE.Mesh(labelGeo, labelMat);
        labelMesh.rotation.x = -Math.PI / 2;
        labelMesh.position.y = 0.16 + bh + 0.23;
        hallGroup.add(labelMesh);
        disposables.push(labelTex, labelGeo, labelMat);

        // 7. Front occupancy/usage bar mounted cleanly on front crown fascia
        const barMaxW = bw * 0.86;
        const trackGeo = new THREE.BoxGeometry(barMaxW, 0.09, 0.07);
        const trackMat = new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          roughness: 0.65,
        });
        const track = new THREE.Mesh(trackGeo, trackMat);
        track.position.set(0, 0.28, bd / 2 + 0.16);
        hallGroup.add(track);
        disposables.push(trackGeo, trackMat);

        const barGeo = new THREE.BoxGeometry(barMaxW, 0.11, 0.09);
        const usageBarMat = new THREE.MeshStandardMaterial({
          color: statusColor,
          roughness: 0.35,
          metalness: 0.25,
        });
        const usageBar = new THREE.Mesh(barGeo, usageBarMat);
        const pct = THREE.MathUtils.clamp(item.utilizationPct / 100, 0.04, 1);
        usageBar.scale.x = pct;
        usageBar.position.set(-barMaxW * (1 - pct) / 2, 0.28, bd / 2 + 0.18);
        hallGroup.add(usageBar);
        disposables.push(barGeo, usageBarMat);

        // 8. Selection / hover halo frame around plinth base
        const ringGeo = new THREE.RingGeometry(
          Math.max(bw, bd) * 0.64,
          Math.max(bw, bd) * 0.74,
          4
        );
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x1e3a5f,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        });
        const selectRing = new THREE.Mesh(ringGeo, ringMat);
        selectRing.rotation.x = -Math.PI / 2;
        selectRing.rotation.z = Math.PI / 4;
        selectRing.position.y = 0.03;
        selectRing.visible = selectedRef.current === room.facilityId;
        hallGroup.add(selectRing);
        disposables.push(ringGeo, ringMat);

        // Simplified invisible raycast hit box
        const hitGeo = new THREE.BoxGeometry(bw + 0.4, bh + 0.6, bd + 0.4);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitBox = new THREE.Mesh(hitGeo, hitMat);
        hitBox.position.y = (bh + 0.6) / 2;
        hitBox.userData = { facilityId: room.facilityId };
        hallGroup.add(hitBox);
        pickables.push(hitBox);
        disposables.push(hitGeo, hitMat);

        const worldBase = new THREE.Vector3(zx + rx, 0.24 + bh * 0.5, zz + rz);
        hallNodes.set(room.facilityId, {
          group: hallGroup,
          hitBox,
          crownMat,
          glassMat,
          bodyMat,
          usageBar,
          usageBarMat,
          selectRing,
          labelMesh,
          labelMat,
          barMaxW,
          basePos: worldBase,
          height: bh,
        });
      });
    });

    // Render-on-demand loop with smooth camera transitions & software-GL fence sync
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let animatingCamera = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } catch {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        if (animatingCamera) {
          const factor = 1 - Math.exp(-7.5 * Math.max(dt, 0.016));
          camera.position.lerp(_camPosGoal, factor);
          controls.target.lerp(_camTargetGoal, factor);
          if (
            camera.position.distanceTo(_camPosGoal) < 0.08 &&
            controls.target.distanceTo(_camTargetGoal) < 0.08
          ) {
            camera.position.copy(_camPosGoal);
            controls.target.copy(_camTargetGoal);
            animatingCamera = false;
          } else {
            renderDirty = true;
          }
        }

        const needsDamp = controls.update();
        if (needsDamp && !isSoftwareGl) renderDirty = true;

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const onControlStart = () => {
      animatingCamera = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    // Sync function updates materials & roof labels cleanly without tearing down WebGL
    const syncItems = (nextItems: Campus3DHallItem[], selId: string | null) => {
      for (const item of nextItems) {
        const node = hallNodes.get(item.classroom.facilityId);
        if (!node) continue;

        const colorHex = STATUS_HEX[item.status] ?? 0x059669;
        const dimmed = !item.matchesFilter;
        const displayColor = dimmed ? 0xcbd5e1 : colorHex;

        node.crownMat.color.setHex(displayColor);
        node.crownMat.emissive.setHex(displayColor);
        node.crownMat.emissiveIntensity = dimmed
          ? 0
          : selId === item.classroom.facilityId
            ? 0.25
            : 0.08;

        node.glassMat.color.setHex(displayColor);
        node.glassMat.opacity = dimmed ? 0.32 : 0.85;

        node.bodyMat.color.setHex(dimmed ? 0xe2e8f0 : 0xf8fafc);

        node.usageBarMat.color.setHex(displayColor);
        const pct = THREE.MathUtils.clamp(item.utilizationPct / 100, 0.05, 1);
        node.usageBar.scale.x = pct;
        node.usageBar.position.x = (-node.barMaxW * (1 - pct)) / 2;
        node.usageBar.visible = !dimmed;

        node.selectRing.visible = selId === item.classroom.facilityId;

        const prevTex = node.labelMat.map;
        const nextTex = createHallRoofTexture(
          item.classroom.facilityId,
          shortenHallLabel(item.classroom),
          item.classroom.capacity,
          item.badgeText,
          displayColor,
          maxAnisotropy
        );
        node.labelMat.map = nextTex;
        node.labelMat.needsUpdate = true;
        prevTex?.dispose();
      }
      requestRender();
    };

    const flyToPreset = (p: CameraPreset) => {
      if (p === 'top') {
        _camPosGoal.set(0, 56, 0.5);
        _camTargetGoal.set(0, 0, 0);
      } else if (p === 'front') {
        _camPosGoal.set(0, 12, 46);
        _camTargetGoal.set(0, 1.2, 0);
      } else {
        _camPosGoal.set(28, 25, 36);
        _camTargetGoal.set(0, 0.8, 0);
      }
      if (isSoftwareGl) {
        camera.position.copy(_camPosGoal);
        controls.target.copy(_camTargetGoal);
        animatingCamera = false;
      } else {
        animatingCamera = true;
      }
      requestRender();
    };

    const focusFacility = (id: string) => {
      const node = hallNodes.get(id);
      if (!node) return;
      _camTargetGoal.copy(node.basePos);
      _camPosGoal.set(node.basePos.x + 8, node.basePos.y + 9, node.basePos.z + 10);
      if (isSoftwareGl) {
        camera.position.copy(_camPosGoal);
        controls.target.copy(_camTargetGoal);
        animatingCamera = false;
      } else {
        animatingCamera = true;
      }
      requestRender();
    };

    sceneApiRef.current = { syncItems, flyToPreset, focusFacility };

    // Raycasting pointer interactions (throttled hover, crisp click)
    const raycaster = new THREE.Raycaster();
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverCheck = 0;

    const getHitId = (ev: PointerEvent): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_rayMouse, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      return hits.length > 0 ? (hits[0].object.userData.facilityId as string) : null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownX = ev.clientX;
      pointerDownY = ev.clientY;
    };
    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY);
      if (moved > 6) return; // ignore orbit drag
      const id = getHitId(ev);
      if (id) {
        onSelectRef.current(id);
      }
    };
    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      const id = getHitId(ev);
      renderer.domElement.style.cursor = id ? 'pointer' : 'grab';
      setHoveredId((prev) => (prev === id ? prev : id));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container || disposed) return;
      const nw = container.clientWidth || 960;
      const nh = container.clientHeight || 540;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      sceneApiRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      controls.dispose();
      hallNodes.forEach((n) => {
        n.labelMat.map?.dispose();
      });
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, []);

  const handlePreset = (next: CameraPreset) => {
    setPreset(next);
    sceneApiRef.current?.flyToPreset(next);
  };

  return (
    <div className="relative rounded-2xl border border-slate-200 bg-[#eef3f8] overflow-hidden shadow-xs">
      {/* Dedicated WebGL Mount Container (100% unobstructed center) */}
      <div
        ref={mountRef}
        className="w-full h-[460px] sm:h-[540px] lg:h-[580px] select-none"
        aria-label="Interactive 3D BCAS lecture halls campus map"
      />

      {/* Minimal Top-Left Title Badge */}
      <div className="absolute top-3.5 left-3.5 pointer-events-none bg-white/95 border border-slate-200 rounded-xl px-3.5 py-2 shadow-xs">
        <div className="text-[11px] font-bold text-slate-900 leading-tight">
          3D Campus Halls · {physicalItems.length} Spaces
        </div>
        <div className="text-[10px] text-slate-500 mt-0.5">{modeLabel}</div>
      </div>

      {/* Subtle Hover Tooltip anchored top-center-left only when hovering a hall */}
      {hoveredItem && (
        <div className="absolute top-3.5 right-3.5 pointer-events-none bg-[#112238]/95 text-white rounded-xl px-3.5 py-2 shadow-md max-w-[230px]">
          <div className="text-xs font-bold truncate">
            {hoveredItem.classroom.facilityId} · {hoveredItem.classroom.name}
          </div>
          <div className="text-[11px] text-sky-200 mt-0.5">
            {hoveredItem.classroom.capacity} seats · {hoveredItem.badgeText}
          </div>
          <div className="text-[10px] text-slate-300 mt-0.5 truncate">
            {hoveredItem.subtitleText}
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (solid/rgba surfaces, no backdrop-blur over WebGL) */}
      <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 max-w-[min(900px,95%)] w-max flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold text-slate-700 bg-white/95 border border-slate-200 border-b-0 rounded-t-lg hover:bg-slate-50 transition-colors"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockOpen ? 'Hide Controls' : 'Show Controls'}</span>
        </button>

        {dockOpen && (
          <div className="bg-white/95 border border-slate-200 rounded-xl rounded-t-none sm:rounded-t-xl px-3.5 py-2.5 shadow-sm flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {/* Camera presets */}
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'iso', label: '3D Iso', icon: Compass },
                  { id: 'top', label: 'Top Plan', icon: Layers },
                  { id: 'front', label: 'Front', icon: Maximize2 },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handlePreset(id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    preset === id
                      ? 'bg-[#1e3a5f] text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{label}</span>
                </button>
              ))}
              {selectedFacilityId && (
                <button
                  type="button"
                  onClick={() => sceneApiRef.current?.focusFacility(selectedFacilityId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Focus Hall</span>
                </button>
              )}
            </div>

            <div className="hidden sm:block h-4 w-px bg-slate-200" />

            {/* Static color legend swatches (zero pulsating dots) */}
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
                Free
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-600" />
                Partial
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-600" />
                Booked
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-500" />
                Maintenance
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
