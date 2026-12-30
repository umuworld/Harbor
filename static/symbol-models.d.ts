export type Market = 'crypto' | 'us' | 'cn' | 'commodity';
export interface SymbolDescriptor {
  id: string; // market:symbol, e.g. cn:600519.SS; never drop exchange suffixes
  symbol: string;
  market: Market;
  name: string;
  exchange: string;
  kind: '' | 'SPOT' | 'SWAP';
  aliases: string; // Chinese names, full pinyin, initials and English aliases
  source: 'OKX' | 'Yahoo Finance';
  currency: string;
  price: number | null;
  change: number | null;
  quoteTime: number | null; // UTC milliseconds; rendered in Asia/Shanghai
  quoteStatus?: string;
  tradable: boolean; // public discovery does not grant account execution permission
}
export interface AnalyzeSymbolRequest { symbol: string; market: Market; timeframe: '1h'; }
export interface SymbolResearchJob {
  id: string; source: 'symbol'; inst: string; descriptor: SymbolDescriptor;
  timeframe: '1h'; status: 'queued'|'running'|'complete'|'failed'|'canceled';
  stage: string; reports: Record<string,string>;
  rating: 'Buy'|'Overweight'|'Hold'|'Underweight'|'Sell'|'REVIEW'|null;
  error: string;
}
