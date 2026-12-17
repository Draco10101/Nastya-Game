import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export interface ProceduralTextures {
  roadMap: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
  awningMap: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  snowflakeSprite: THREE.CanvasTexture;
  clockFace: THREE.CanvasTexture;
  shopPadMap: THREE.CanvasTexture;
  garageSign: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Damp slate alpine cobblestone/asphalt road (albedo + bump)
  const [rCanvas, rCtx] = makeCanvas(256, 256);
  const [rbCanvas, rbCtx] = makeCanvas(256, 256);

  rCtx.fillStyle = '#334252';
  rCtx.fillRect(0, 0, 256, 256);
  rbCtx.fillStyle = '#808080';
  rbCtx.fillRect(0, 0, 256, 256);

  // Subtle asphalt pebble speckle & slight cobbled rhythm
  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    const offset = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      const x = col * 32 + offset;
      const shade = 48 + Math.floor(rand() * 18);
      rCtx.fillStyle = `rgb(${shade}, ${shade + 11}, ${shade + 22})`;
      rCtx.fillRect(x + 1, y + 1, 30, 14);
      const bVal = 116 + Math.floor(rand() * 44);
      rbCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
      rbCtx.fillRect(x + 2, y + 2, 28, 12);
    }
  }

  for (let i = 0; i < 1600; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const bright = rand() > 0.5;
    rCtx.fillStyle = bright ? 'rgba(130, 155, 178, 0.14)' : 'rgba(16, 24, 32, 0.22)';
    rCtx.fillRect(x, y, 2, 2);
  }

  const roadMap = new THREE.CanvasTexture(rCanvas);
  roadMap.colorSpace = THREE.SRGBColorSpace;
  roadMap.wrapS = roadMap.wrapT = THREE.RepeatWrapping;
  roadMap.repeat.set(14, 14);
  roadMap.anisotropy = aniso;

  const roadBump = new THREE.CanvasTexture(rbCanvas);
  roadBump.wrapS = roadBump.wrapT = THREE.RepeatWrapping;
  roadBump.repeat.set(14, 14);
  roadBump.anisotropy = aniso;

  // 2. Soft snow surface micro-relief bump map (linear)
  const [sCanvas, sCtx] = makeCanvas(128, 128);
  sCtx.fillStyle = '#808080';
  sCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 320; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const r = 3 + rand() * 10;
    const v = rand() > 0.5 ? 165 : 95;
    const g = sCtx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${v},${v},${v},0.32)`);
    g.addColorStop(1, 'rgba(128,128,128,0)');
    sCtx.fillStyle = g;
    sCtx.beginPath();
    sCtx.arc(x, y, r, 0, Math.PI * 2);
    sCtx.fill();
  }
  const snowBump = new THREE.CanvasTexture(sCanvas);
  snowBump.wrapS = snowBump.wrapT = THREE.RepeatWrapping;
  snowBump.repeat.set(12, 12);

  // 3. Striped crimson & cream bakery awning
  const [aCanvas, aCtx] = makeCanvas(128, 64);
  for (let i = 0; i < 8; i++) {
    aCtx.fillStyle = i % 2 === 0 ? '#c43b2b' : '#f4eee0';
    aCtx.fillRect(i * 16, 0, 16, 64);
  }
  aCtx.fillStyle = 'rgba(0,0,0,0.12)';
  aCtx.fillRect(0, 52, 128, 12);
  const awningMap = new THREE.CanvasTexture(aCanvas);
  awningMap.colorSpace = THREE.SRGBColorSpace;
  awningMap.anisotropy = aniso;

  // 4. Hazard marigold / charcoal diagonal stripes for plow cheek plates & garage trim
  const [hCanvas, hCtx] = makeCanvas(128, 128);
  hCtx.fillStyle = '#f0a500';
  hCtx.fillRect(0, 0, 128, 128);
  hCtx.fillStyle = '#1f2830';
  for (let i = -128; i < 256; i += 32) {
    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i + 16, 0);
    hCtx.lineTo(i - 112, 128);
    hCtx.lineTo(i - 128, 128);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardMap = new THREE.CanvasTexture(hCanvas);
  hazardMap.colorSpace = THREE.SRGBColorSpace;
  hazardMap.wrapS = hazardMap.wrapT = THREE.RepeatWrapping;

  // 5. Soft radial contact shadow
  const [csCanvas, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 14, 64, 64, 60);
  csGrad.addColorStop(0, 'rgba(12, 22, 34, 0.72)');
  csGrad.addColorStop(0.55, 'rgba(12, 22, 34, 0.34)');
  csGrad.addColorStop(1, 'rgba(12, 22, 34, 0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csCanvas);

  // 6. Soft glowing snowflake particle sprite
  const [sfCanvas, sfCtx] = makeCanvas(64, 64);
  const sfGrad = sfCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  sfGrad.addColorStop(0, 'rgba(255,255,255,1)');
  sfGrad.addColorStop(0.5, 'rgba(240,248,255,0.85)');
  sfGrad.addColorStop(1, 'rgba(240,248,255,0)');
  sfCtx.fillStyle = sfGrad;
  sfCtx.fillRect(0, 0, 64, 64);
  const snowflakeSprite = new THREE.CanvasTexture(sfCanvas);
  snowflakeSprite.colorSpace = THREE.SRGBColorSpace;

  // 7. Cozy warm backlit Clock Tower face
  const [clCanvas, clCtx] = makeCanvas(128, 128);
  clCtx.fillStyle = '#fff3d1';
  clCtx.beginPath();
  clCtx.arc(64, 64, 60, 0, Math.PI * 2);
  clCtx.fill();
  clCtx.strokeStyle = '#3a2d22';
  clCtx.lineWidth = 6;
  clCtx.stroke();
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const inner = i % 3 === 0 ? 40 : 46;
    clCtx.beginPath();
    clCtx.moveTo(64 + Math.cos(ang) * inner, 64 + Math.sin(ang) * inner);
    clCtx.lineTo(64 + Math.cos(ang) * 53, 64 + Math.sin(ang) * 53);
    clCtx.lineWidth = i % 3 === 0 ? 4.5 : 2.5;
    clCtx.stroke();
  }
  clCtx.lineCap = 'round';
  clCtx.lineWidth = 5;
  clCtx.beginPath();
  clCtx.moveTo(64, 64);
  clCtx.lineTo(44, 48);
  clCtx.stroke();
  clCtx.lineWidth = 3.5;
  clCtx.beginPath();
  clCtx.moveTo(64, 64);
  clCtx.lineTo(82, 34);
  clCtx.stroke();
  clCtx.fillStyle = '#c43b2b';
  clCtx.beginPath();
  clCtx.arc(64, 64, 5, 0, Math.PI * 2);
  clCtx.fill();
  const clockFace = new THREE.CanvasTexture(clCanvas);
  clockFace.colorSpace = THREE.SRGBColorSpace;

  // 8. Painted Garage Shop drive-in pad decal (crisp slate backing so it reads over both snow & road)
  const [spCanvas, spCtx] = makeCanvas(256, 256);
  spCtx.clearRect(0, 0, 256, 256);
  spCtx.fillStyle = 'rgba(20, 34, 44, 0.82)';
  spCtx.fillRect(20, 44, 216, 168);
  spCtx.strokeStyle = '#ffbe33';
  spCtx.lineWidth = 12;
  spCtx.strokeRect(20, 44, 216, 168);
  spCtx.fillStyle = '#ffdf7e';
  spCtx.font = '800 50px sans-serif';
  spCtx.textAlign = 'center';
  spCtx.textBaseline = 'middle';
  spCtx.fillText('SHOP', 128, 130);
  const shopPadMap = new THREE.CanvasTexture(spCanvas);
  shopPadMap.colorSpace = THREE.SRGBColorSpace;
  shopPadMap.anisotropy = aniso;

  // 9. Bold enamel rooftop GARAGE sign texture
  const [gsCanvas, gsCtx] = makeCanvas(256, 64);
  gsCtx.fillStyle = '#f0a500';
  gsCtx.fillRect(0, 0, 256, 64);
  gsCtx.strokeStyle = '#182732';
  gsCtx.lineWidth = 6;
  gsCtx.strokeRect(4, 4, 248, 56);
  gsCtx.fillStyle = '#182732';
  gsCtx.font = '900 38px sans-serif';
  gsCtx.textAlign = 'center';
  gsCtx.textBaseline = 'middle';
  gsCtx.fillText('GARAGE', 128, 34);
  const garageSign = new THREE.CanvasTexture(gsCanvas);
  garageSign.colorSpace = THREE.SRGBColorSpace;
  garageSign.anisotropy = aniso;

  return {
    roadMap,
    roadBump,
    snowBump,
    awningMap,
    hazardMap,
    contactShadow,
    snowflakeSprite,
    clockFace,
    shopPadMap,
    garageSign,
    dispose() {
      roadMap.dispose();
      roadBump.dispose();
      snowBump.dispose();
      awningMap.dispose();
      hazardMap.dispose();
      contactShadow.dispose();
      snowflakeSprite.dispose();
      clockFace.dispose();
      shopPadMap.dispose();
      garageSign.dispose();
    },
  };
}
