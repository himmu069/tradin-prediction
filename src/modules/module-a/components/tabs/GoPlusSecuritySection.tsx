import React, { useState } from 'react';
import { Btn } from '../Btn';
import { cyberCard, cyberTitle, cyberInput, cyberSelect, greenBadge, redBadge } from '../cyberStyles';
import { HonestBadge } from '../HonestBadge';
import { TextScramble } from '@/components/motion-primitives/text-scramble';

export interface GoPlusSecuritySectionProps {
  apiUrl: string;
}

export const NETWORK_PRESETS = [
  {
    chain: '1',
    chainLabel: 'Ethereum',
    sampleName: 'USDT (Ethereum)',
    address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
  },
  {
    chain: '56',
    chainLabel: 'BNB Smart Chain (BSC)',
    sampleName: 'USDT (BSC)',
    address: '0x55d398326f99059ff775485246999027b3197955',
  },
  {
    chain: 'solana',
    chainLabel: 'Solana',
    sampleName: 'USDT (Solana SPL)',
    address: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  },
] as const;

export interface NormalizedSecurityReport {
  success: boolean;
  address: string;
  chain: string;
  tokenName?: string;
  tokenSymbol?: string;
  isHoneypot: boolean;
  buyTax: number;
  sellTax: number;
  isOpenSource: boolean;
  isMintable?: boolean;
  isProxy?: boolean;
  riskLevel: 'CRITICAL' | 'LOW';
  threatFlags: string[];
  source: string;
  timestamp: string;
  holderCount?: string;
}

export function GoPlusSecuritySection({ apiUrl }: GoPlusSecuritySectionProps): React.JSX.Element {
  const [chain, setChain] = useState<string>('1');
  const [address, setAddress] = useState<string>('0xdac17f958d2ee523a2206206994597c13d831ec7');
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<NormalizedSecurityReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Helper conforming to the required client fetch & validation signature
  const checkTokenSecurity = async (selectedChain: string, targetAddress: string) => {
    const cleanAddress = targetAddress.trim();

    // Format validation
    if (selectedChain === 'solana') {
      if (cleanAddress.startsWith('0x') || cleanAddress.length < 32) {
        throw new Error('Please enter a valid Solana Base58 token address.');
      }
    } else {
      if (!cleanAddress.startsWith('0x') || cleanAddress.length !== 42) {
        throw new Error('Please enter a valid EVM 0x contract address.');
      }
    }

    const endpoint = `${apiUrl}/api/security/goplus?chain=${encodeURIComponent(selectedChain)}&address=${encodeURIComponent(cleanAddress)}`;
    const response = await fetch(endpoint);
    if (!response.ok) {
      const errorJson = await response.json().catch(() => null);
      throw new Error(
        errorJson?.message ||
          errorJson?.error?.message ||
          `Security scanner returned HTTP status ${response.status}`
      );
    }

    const data = await response.json();
    // EVM response is keyed by lowercase address; Solana is keyed by exact mint
    const lookupKey = selectedChain === 'solana' ? cleanAddress : cleanAddress.toLowerCase();
    const report = data.result?.[lookupKey] || data.result;

    if (!report) {
      throw new Error('No security metadata found for this contract address.');
    }

    // Return combined normalized structure
    if (data.report) {
      return data.report as NormalizedSecurityReport;
    }

    // Client-side fallback normalizer if raw data was returned
    const isSol = selectedChain === 'solana';
    const isHp = !isSol && (report.is_honeypot === '1' || report.is_honeypot === true);
    const buyT = report.buy_tax ? parseFloat(report.buy_tax) * 100 : 0;
    const sellT = report.sell_tax ? parseFloat(report.sell_tax) * 100 : 0;
    const isOs = isSol ? true : report.is_open_source === '1';

    const flags: string[] = [];
    if (isHp) flags.push('HONEYPOT_DETECTED');
    if (buyT > 10) flags.push(`HIGH_BUY_TAX (${buyT.toFixed(1)}%)`);
    if (sellT > 10) flags.push(`HIGH_SELL_TAX (${sellT.toFixed(1)}%)`);
    if (report.cannot_sell_all === '1') flags.push('CANNOT_SELL_ALL');
    if (report.cannot_buy === '1') flags.push('CANNOT_BUY');
    if (report.freezable?.status === '1') flags.push('FREEZABLE_AUTHORITY');
    if (report.mintable?.status === '1' || report.is_mintable === '1') flags.push('MINTABLE_TOKEN');
    if (report.is_proxy === '1') flags.push('UPGRADABLE_PROXY');

    return {
      success: true,
      address: cleanAddress,
      chain: selectedChain === '1' ? 'Ethereum (Mainnet)' : selectedChain === '56' ? 'BNB Smart Chain (BSC)' : 'Solana',
      tokenName: report.token_name || report.metadata?.name || 'Token',
      tokenSymbol: report.token_symbol || report.metadata?.symbol || 'TKN',
      isHoneypot: isHp,
      buyTax: buyT,
      sellTax: sellT,
      isOpenSource: isOs,
      isMintable: report.is_mintable === '1' || report.mintable?.status === '1',
      isProxy: report.is_proxy === '1',
      riskLevel: (isHp || buyT > 25 || sellT > 25 ? 'CRITICAL' : 'LOW') as 'CRITICAL' | 'LOW',
      threatFlags: flags,
      source: 'GoPlus Security Intelligence Network',
      timestamp: new Date().toISOString(),
      holderCount: report.holder_count,
    };
  };

  const runCheck = async (): Promise<void> => {
    if (!address.trim()) return;
    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const securityReport = await checkTokenSecurity(chain, address);
      setResult(securityReport);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'GoPlus check failed';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPreset = (preset: (typeof NETWORK_PRESETS)[number]): void => {
    setChain(preset.chain);
    setAddress(preset.address);
    setResult(null);
    setError(null);
  };

  const handleChainChange = (newChain: string): void => {
    setChain(newChain);
    // Auto-update to reliable default if address was one of the presets or empty
    const matchedPreset = NETWORK_PRESETS.find((p) => p.chain === newChain);
    if (matchedPreset) {
      setAddress(matchedPreset.address);
    }
    setResult(null);
    setError(null);
  };

  return (
    <section style={cyberCard}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={cyberTitle}>LIVE GOPLUS SECURITY CHECK</div>
        <HonestBadge type="INTERNAL" source="GoPlus Multi-Chain Gateway" />
      </div>

      {/* Preset Quick Selectors */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <span style={{ fontSize: 11, color: '#94a3b8', display: 'inline-flex', alignItems: 'center' }}>
          Quick Presets:
        </span>
        {NETWORK_PRESETS.map((preset) => (
          <button
            key={preset.sampleName}
            type="button"
            onClick={(): void => handleSelectPreset(preset)}
            style={{
              background: chain === preset.chain && address === preset.address ? '#6b9e75' : '#f6f9f6',
              border: `1px solid ${chain === preset.chain && address === preset.address ? '#6b9e75' : '#b2c8cd'}`,
              color: chain === preset.chain && address === preset.address ? '#ffffff' : '#101912',
              borderRadius: 6,
              padding: '4px 10px',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {preset.sampleName}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 14 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 11, color: '#8aa2b2', fontWeight: 700 }}>CHAIN NETWORK</label>
          <select
            value={chain}
            onChange={(e): void => handleChainChange(e.target.value)}
            style={{ ...cyberSelect, minWidth: 180 }}
            aria-label="Select chain"
          >
            <option value="1" style={{ background: '#ffffff', color: '#101912' }}>Ethereum (Chain ID: 1)</option>
            <option value="56" style={{ background: '#ffffff', color: '#101912' }}>BNB Smart Chain (BSC)</option>
            <option value="solana" style={{ background: '#ffffff', color: '#101912' }}>Solana (SPL)</option>
          </select>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 260 }}>
          <label style={{ fontSize: 11, color: '#8aa2b2', fontWeight: 700 }}>CONTRACT / TOKEN ADDRESS</label>
          <input
            type="text"
            value={address}
            onChange={(e): void => setAddress(e.target.value)}
            style={{ ...cyberInput, width: '100%', boxSizing: 'border-box' }}
            placeholder={chain === 'solana' ? 'Base58 Solana Mint Address...' : '0x... EVM Contract Address'}
            aria-label="Token address"
          />
        </div>

        <Btn onClick={runCheck} loading={loading} label="Run GoPlus Security Check" />
      </div>

      {error && <div style={errorBox}>✕ {error}</div>}

      {result && (
        <div style={resultBox}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
            <span style={result.isHoneypot ? redBadge : greenBadge}>
              <TextScramble key={`${result.address}-${result.isHoneypot}`} trigger={true} duration={0.8} speed={0.03} as="span">
                {result.isHoneypot ? '🚨 HONEYPOT' : '✓ SAFE CONTRACT'}
              </TextScramble>
            </span>
            <span style={riskPill(result.riskLevel)}>
              <TextScramble key={`${result.address}-${result.riskLevel}`} trigger={true} duration={0.8} speed={0.03} as="span">
                {`${result.riskLevel} RISK`}
              </TextScramble>
            </span>
            <span style={sourcePill}>{result.source}</span>
            {result.tokenSymbol && (
              <span style={{ fontSize: 12, fontWeight: 700, color: '#101912', marginLeft: 'auto' }}>
                {result.tokenName ? `${result.tokenName} (${result.tokenSymbol})` : result.tokenSymbol}
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8, marginBottom: 12 }}>
            <div style={statItem}>
              <span style={{ color: '#8aa2b2', fontSize: 11 }}>Buy Tax</span>
              <span style={{ color: result.buyTax > 10 ? '#8aa2b2' : '#6b9e75', fontWeight: 700, fontSize: 14 }}>
                {result.buyTax.toFixed(2)}%
              </span>
            </div>
            <div style={statItem}>
              <span style={{ color: '#8aa2b2', fontSize: 11 }}>Sell Tax</span>
              <span style={{ color: result.sellTax > 10 ? '#8aa2b2' : '#6b9e75', fontWeight: 700, fontSize: 14 }}>
                {result.sellTax.toFixed(2)}%
              </span>
            </div>
            <div style={statItem}>
              <span style={{ color: '#8aa2b2', fontSize: 11 }}>Contract Open Source</span>
              <span style={{ color: result.isOpenSource ? '#6b9e75' : '#8aa2b2', fontWeight: 700, fontSize: 14 }}>
                {result.isOpenSource ? 'YES' : 'NO'}
              </span>
            </div>
            <div style={statItem}>
              <span style={{ color: '#8aa2b2', fontSize: 11 }}>Network</span>
              <span style={{ fontWeight: 600, fontSize: 13, color: '#101912' }}>{result.chain}</span>
            </div>
            {result.holderCount && (
              <div style={statItem}>
                <span style={{ color: '#8aa2b2', fontSize: 11 }}>Tracked Holders</span>
                <span style={{ fontWeight: 600, fontSize: 13, color: '#101912' }}>
                  {parseInt(result.holderCount, 10).toLocaleString()}
                </span>
              </div>
            )}
            {result.isMintable !== undefined && (
              <div style={statItem}>
                <span style={{ color: '#8aa2b2', fontSize: 11 }}>Mint Authority</span>
                <span style={{ color: result.isMintable ? '#8aa2b2' : '#6b9e75', fontWeight: 700, fontSize: 14 }}>
                  {result.isMintable ? 'MINTABLE' : 'FIXED SUPPLY'}
                </span>
              </div>
            )}
          </div>

          {result.threatFlags.length > 0 && (
            <div style={{ marginTop: 10, borderTop: '1px solid #b2c8cd', paddingTop: 10 }}>
              <div style={{ fontSize: 11, color: '#8aa2b2', fontWeight: 700, marginBottom: 6 }}>
                DETECTED THREAT & PERMISSION FLAGS:
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {result.threatFlags.map((flag) => (
                  <span key={flag} style={redBadge}>
                    {flag}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div style={{ fontSize: 11, color: '#8aa2b2', marginTop: 12 }}>
            Audited address: <code style={{ color: '#6b9e75' }}>
              <TextScramble key={result.address} trigger={true} duration={0.8} speed={0.03} as="span">
                {result.address}
              </TextScramble>
            </code> · {new Date(result.timestamp).toLocaleTimeString()}
          </div>
        </div>
      )}
    </section>
  );
}

const riskPill = (l: 'CRITICAL' | 'LOW'): React.CSSProperties => ({
  background: l === 'CRITICAL' ? 'rgba(138,162,178,0.2)' : 'rgba(107,158,117,0.15)',
  color: l === 'CRITICAL' ? '#8aa2b2' : '#6b9e75',
  border: `1px solid ${l === 'CRITICAL' ? '#8aa2b2' : '#6b9e75'}`,
  borderRadius: 999,
  padding: '2px 10px',
  fontSize: 11,
  fontWeight: 800,
});

const sourcePill: React.CSSProperties = {
  background: '#f6f9f6',
  color: '#8aa2b2',
  border: '1px solid #b2c8cd',
  borderRadius: 999,
  padding: '2px 10px',
  fontSize: 11,
  fontWeight: 700,
};

const resultBox: React.CSSProperties = {
  marginTop: 4,
  background: '#f6f9f6',
  border: '1px solid #b2c8cd',
  borderRadius: 8,
  padding: 14,
};

const errorBox: React.CSSProperties = {
  background: 'rgba(138,162,178,0.15)',
  border: '1px solid #8aa2b2',
  borderRadius: 8,
  padding: '10px 14px',
  color: '#101912',
  fontSize: 13,
  fontWeight: 700,
};

const statItem: React.CSSProperties = {
  background: '#ffffff',
  border: '1px solid #b2c8cd',
  borderRadius: 6,
  padding: '8px 12px',
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
};
