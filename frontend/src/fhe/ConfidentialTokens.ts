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
  underlyingDecimals: number;
  /** Official Zama Sepolia ERC-7984 Confidential Wrapper address */
  wrapperAddress: string;
  /** Official Zama Sepolia publicly mintable ERC-20 underlying token address */
  underlyingAddress: string;
  /** Amount minted per real on-chain testnet faucet claim (human units) */
  faucetAmount: number;
  icon: string;
  defaultStake: number;
  stakePresets: number[];
  accentColor: string;
}

export const ZAMA_PIXEL_BADGE = zamaBadgeIcon;
export const ZAMA_SEPOLIA_WRAPPERS_REGISTRY = '0x2f0750Bbb0A246059d80e94c454586a7F27a128e';
export const ZAMA_OFFICIAL_FAUCET_URL = 'https://faucet.testnet.zama.org';

/**
 * Official Zama Protocol Ethereum Sepolia (Chain ID 11155111) ERC-7984 Confidential Wrappers
 * and publicly mintable underlying ERC-20 testnet tokens.
 * Source: https://docs.zama.org/protocol/protocol-apps/addresses/testnet/sepolia
 */
export const CONFIDENTIAL_TOKENS: Record<ConfidentialTokenSymbol, ConfidentialTokenConfig> = {
  cUSDT: {
    id: 0,
    symbol: 'cUSDT',
    name: 'Confidential USDT (Zama Sepolia)',
    decimals: 6,
    underlyingDecimals: 6,
    wrapperAddress: '0x4E7B06D78965594eB5EF5414c357ca21E1554491',
    underlyingAddress: '0xa7dA08FafDC9097Cc0E7D4f113A61e31d7e8e9b0',
    faucetAmount: 500,
    icon: cusdtIcon,
    defaultStake: 25,
    stakePresets: [10, 25, 50, 100],
    accentColor: '#6b7a5c',
  },
  cUSDC: {
    id: 1,
    symbol: 'cUSDC',
    name: 'Confidential USDC (Zama Sepolia)',
    decimals: 6,
    underlyingDecimals: 6,
    wrapperAddress: '0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639',
    underlyingAddress: '0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF',
    faucetAmount: 500,
    icon: cusdcIcon,
    defaultStake: 25,
    stakePresets: [10, 25, 50, 100],
    accentColor: '#7b919e',
  },
  cETH: {
    id: 2,
    symbol: 'cETH',
    name: 'Confidential WETH (Zama Sepolia)',
    decimals: 6,
    underlyingDecimals: 18,
    wrapperAddress: '0x46208622DA27d91db4f0393733C8BA082ed83158',
    underlyingAddress: '0xff54739b16576FA5402F211D0b938469Ab9A5f3F',
    faucetAmount: 1,
    icon: cethIcon,
    defaultStake: 0.05,
    stakePresets: [0.01, 0.05, 0.1, 0.25],
    accentColor: '#d9d1bf',
  },
  cZAMA: {
    id: 3,
    symbol: 'cZAMA',
    name: 'Confidential ZAMA (Zama Sepolia)',
    decimals: 6,
    underlyingDecimals: 18,
    wrapperAddress: '0xf2D628d2598aF4eAF94CB76a437Ff86CA78FfbFB',
    underlyingAddress: '0x75355a85c6FB9df5f0C80FF54e8747EEe9a0BF57',
    faucetAmount: 1000,
    icon: czamaIcon,
    defaultStake: 100,
    stakePresets: [25, 100, 250, 500],
    accentColor: '#e2a246',
  },
};

export const CONFIDENTIAL_TOKEN_LIST: ConfidentialTokenConfig[] = [
  CONFIDENTIAL_TOKENS.cUSDT,
  CONFIDENTIAL_TOKENS.cUSDC,
  CONFIDENTIAL_TOKENS.cETH,
  CONFIDENTIAL_TOKENS.cZAMA,
];

export const ERC20_MINTABLE_ABI = [
  'function mint(address to, uint256 amount) external',
  'function approve(address spender, uint256 amount) external returns (bool)',
  'function allowance(address owner, address spender) external view returns (uint256)',
  'function balanceOf(address account) external view returns (uint256)',
  'function decimals() external view returns (uint8)',
];

export const ERC7984_WRAPPER_ABI = [
  'function confidentialBalanceOf(address account) external view returns (bytes32)',
  'function wrap(address to, uint256 amount) external',
  'function decimals() external view returns (uint8)',
];

export const VAULT_ABI = [
  'function confidentialBalanceOf(uint8 tokenId, address account) external view returns (bytes32)',
  'function getAllBalanceHandles(address account) external view returns (bytes32[4])',
  'function getWagerInfo(uint256 gameId) external view returns (uint8 tokenId, address host, address guest, bytes32 potHandle, bool active, bool settled)',
  'function requestFaucet(uint8 tokenId) external returns (bytes32)',
  'function confidentialTransfer(uint8 tokenId, address to, bytes32 encryptedAmount, bytes inputProof) external returns (bytes32)',
  'function lockTableWager(uint256 gameId, uint8 tokenId, bytes32 encryptedWager, bytes inputProof) external',
  'function settleTableWager(uint256 gameId, address winner) external',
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
