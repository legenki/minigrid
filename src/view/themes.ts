export type SceneVariant = 'blueprint' | 'mimic';

export interface SceneTheme {
  id: SceneVariant;
  name: string;
  shortLabel: string;
  subtitle: string;
  bgHex: number;
  bgCss: string;
  gridMinor: number;
  gridMajor: number;
  crosshair: number;
  busbar: number;
  cableNominal: number;
  hvAccent: number;
  peGreen: number;
  faultRed: number;
  warnAmber: number;
  unpowered: number;
  panelFill: number;
  panelStroke: number;
  labelMuted: number;
  gridStyle: 'lines' | 'dots';
  showDinRails: boolean;
  showZoneBays: boolean;
  showBolts: boolean;
  showElevationShadow: boolean;
  telemetryStyle: 'oscilloscope' | 'digital_meter';
}

export const SCENE_THEMES: Record<SceneVariant, SceneTheme> = {
  blueprint: {
    id: 'blueprint',
    name: 'DIN-Чертёж 1978',
    shortLabel: 'СЦЕНА A: ЧЕРТЁЖ',
    subtitle: 'Классическая синька европейских справочников с координатной сеткой и осциллографом 50 Гц',
    bgHex: 0x112236,
    bgCss: '#112236',
    gridMinor: 0x1b324d,
    gridMajor: 0x244263,
    crosshair: 0x365b84,
    busbar: 0xf4f6f8,
    cableNominal: 0xf4f6f8,
    hvAccent: 0xe88d2a,
    peGreen: 0x38b764,
    faultRed: 0xef4444,
    warnAmber: 0xf59e0b,
    unpowered: 0x4a607a,
    panelFill: 0x13273e,
    panelStroke: 0x355880,
    labelMuted: 0x7fa0c2,
    gridStyle: 'lines',
    showDinRails: false,
    showZoneBays: false,
    showBolts: false,
    showElevationShadow: false,
    telemetryStyle: 'oscilloscope',
  },
  mimic: {
    id: 'mimic',
    name: 'Мнемосхема диспетчера',
    shortLabel: 'СЦЕНА B: МНЕМОЩИТ',
    subtitle: 'Антрацитовый SCADA-щит с медными шинами, DIN-рейками, LED-индикаторами и вольтметром',
    bgHex: 0x0d1117,
    bgCss: '#0d1117',
    gridMinor: 0x1e2937,
    gridMajor: 0x2d3c4e,
    crosshair: 0x42546a,
    busbar: 0xf6ad55,
    cableNominal: 0xe2e8f0,
    hvAccent: 0xf97316,
    peGreen: 0x22c55e,
    faultRed: 0xf43f5e,
    warnAmber: 0xfbbf24,
    unpowered: 0x475569,
    panelFill: 0x161d27,
    panelStroke: 0x475569,
    labelMuted: 0x94a3b8,
    gridStyle: 'dots',
    showDinRails: true,
    showZoneBays: true,
    showBolts: true,
    showElevationShadow: true,
    telemetryStyle: 'digital_meter',
  },
};

export function getSceneTheme(variant: SceneVariant): SceneTheme {
  return SCENE_THEMES[variant];
}
