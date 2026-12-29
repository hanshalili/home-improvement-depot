export const TRADE_KINDS = ['Contractor', 'Dealer', 'Builder', 'Designer', 'Property manager', 'Other business'] as const;
export interface TradeDetails { company: string; kind: (typeof TRADE_KINDS)[number]; phone: string; license: string }
export interface TradeRequest extends TradeDetails { status: 'pending' | 'approved' | 'declined'; askedAt: number }
