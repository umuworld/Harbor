/** Documentation types for the existing vanilla JS/SVG implementation. */
export interface ChartPoint { t: number; p: number }
export interface ToolItem {
  id: string;
  name: string;
  icon: string; // Trusted, locally defined SVG markup
  shortcut: string;
  drawingType: 'cursor' | 'control' | string;
  anchors: 0 | 1 | 2 | 3 | -1; // -1: path, Enter to finish
  defaults: { color: string; width: number };
}
export interface ToolGroup { id: string; name: string; items: ToolItem[] }
export interface IndicatorConfig {
  id: string;
  name: string;
  abbr: string;
  pane: 'main' | 'sub';
  defaultParams: number[];
  defaultColors: string[];
  lineWidth: number;
  compute: string; // Dispatcher key in indicators(), backed by ChartMath
}
export interface IndicatorState {
  enabled: boolean;
  hidden: boolean;
  params: number[];
  colors: string[];
  lineVisible: boolean[]; // MA/EMA per-period visibility; omitted entries = visible
  width: number;
  reverseVolume: boolean;
}
export interface Drawing {
  id: string;
  type: string;
  points: ChartPoint[];
  color: string;
  width: number;
  dashed?: boolean;
  text?: string;
  scale?: number; // Frozen price units per candle for metric geometry
}
