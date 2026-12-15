import cusdtIcon from '../assets/tokens/token_cusdt.png';
import cusdcIcon from '../assets/tokens/token_cusdc.png';
import cethIcon from '../assets/tokens/token_ceth.png';
import czamaIcon from '../assets/tokens/token_czama.png';
import zamaBadgeIcon from '../assets/tokens/badge_zama_pixel.png';

export type ConfidentialTokenSymbol = 'cUSDT' | 'cUSDC' | 'cETH' | 'cZAMA';

export interface ConfidentialTokenConfig {
  id: 0 | 1 | 2 | 3;
  symbol: ConfidentialTokenSymbol;
  name: string;
  decimals: number;
  icon: string;
  defaultStake: number;
  stakePresets: number[];
  simInitialBalance: number;
  accentColor: string;
}

export const ZAMA_PIXEL_BADGE = zamaBadgeIcon;

export const CONFIDENTIAL_TOKENS: Record<ConfidentialTokenSymbol, ConfidentialTokenConfig> = {
  cUSDT: {
    id: 0,
    symbol: 'cUSDT',
    name: 'Confidential Tether',
    decimals: 6,
    icon: cusdtIcon,
    defaultStake: 25,
    stakePresets: [10, 25, 50, 100],
    simInitialBalance: 500,
    accentColor: '#6b7a5c',
  },
  cUSDC: {
    id: 1,
    symbol: 'cUSDC',
    name: 'Confidential USD Coin',
    decimals: 6,
    icon: cusdcIcon,
    defaultStake: 25,
    stakePresets: [10, 25, 50, 100],
    simInitialBalance: 500,
    accentColor: '#7b919e',
  },
  cETH: {
    id: 2,
    symbol: 'cETH',
    name: 'Confidential Ether',
    decimals: 6,
    icon: cethIcon,
    defaultStake: 0.05,
    stakePresets: [0.01, 0.05, 0.1, 0.25],
    simInitialBalance: 0.25,
    accentColor: '#d9d1bf',
  },
  cZAMA: {
    id: 3,
    symbol: 'cZAMA',
    name: 'Confidential Zama',
    decimals: 6,
    icon: czamaIcon,
    defaultStake: 100,
    stakePresets: [25, 100, 250, 500],
    simInitialBalance: 1000,
    accentColor: '#e2a246',
  },
};

export const CONFIDENTIAL_TOKEN_LIST: ConfidentialTokenConfig[] = [
  CONFIDENTIAL_TOKENS.cUSDT,
  CONFIDENTIAL_TOKENS.cUSDC,
  CONFIDENTIAL_TOKENS.cETH,
  CONFIDENTIAL_TOKENS.cZAMA,
];

export const VAULT_ABI = [
  'function confidentialBalanceOf(uint8 tokenId, address account) external view returns (bytes32)',
  'function getAllBalanceHandles(address account) external view returns (bytes32[4])',
  'function getWagerInfo(uint256 gameId) external view returns (uint8 tokenId, address host, address guest, bytes32 potHandle, bool active, bool settled)',
  'function requestFaucet(uint8 tokenId) external returns (bytes32)',
  'function confidentialTransfer(uint8 tokenId, address to, bytes32 encryptedAmount, bytes inputProof) external returns (bytes32)',
  'function lockTableWager(uint256 gameId, uint8 tokenId, bytes32 encryptedWager, bytes inputProof) external',
  'function settleTableWager(uint256 gameId, address winner) external',
  'event ConfidentialMint(uint8 indexed tokenId, address indexed to, bytes32 newBalanceHandle)',
  'event WagerLocked(uint256 indexed gameId, uint8 indexed tokenId, address indexed player, bytes32 potHandle)',
  'event WagerSettled(uint256 indexed gameId, uint8 indexed tokenId, address indexed winner, bytes32 payoutHandle)',
];

export interface TokenBalanceEntry {
  symbol: ConfidentialTokenSymbol;
  handle: string;
  decryptedBalance: number | null;
  isDecrypted: boolean;
}

export interface ActiveWagerState {
  token: ConfidentialTokenSymbol;
  stakeAmount: number;
  potHandle: string | null;
  isLocked: boolean;
}

export function formatTokenAmount(amount: number, symbol: ConfidentialTokenSymbol): string {
  if (symbol === 'cETH') {
    return amount.toFixed(amount < 0.1 ? 3 : 2);
  }
  return Number.isInteger(amount) ? amount.toString() : amount.toFixed(2);
}
